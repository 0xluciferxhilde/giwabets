// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Drand} from "./Drand.sol";

interface IPoints {
    function give(address to, uint256 amount) external;
}

/// @title GiwaBets PvP: 30 tiles, one number
/// @notice Players put ETH on tiles 1 to 30. drand's random number picks the tile, and the players on it win ETH from
///         all the other tiles.
///
///  - A round waits until two different players are in it. Then it runs for `roundSeconds`. A player who is still
///    alone can take the ETH back at any time.
///  - Which drand number decides is fixed at the moment the round starts to run: the first one published after
///    betting has closed. This contract checks drand's signature itself, so anyone may hand the number in.
///  - The tile is that number modulo 30, plus 1. If nobody is on it, everyone gets all their ETH back.
///  - A tile wins from every other tile as much as it has on it itself, at most. What is more than that goes back to
///    the players who put it there, so a tiny bet can't take a big one. Winners also get their own bet back.
///  - 5% of what is won stays here: a part for GiwaBets, the rest in the Bonanza pot. One in 20 winning rounds is a
///    Bonanza round, picked by the same random number. It adds the pot to the win, up to doubling it.
///  - A round that isn't drawn within two hours can only be returned.
///  - Every tenth round a player is in earns a Mystery Box with GBP in it.
contract GiwaBetsPvp {
    uint256 public constant TILES = 30;
    uint256 public constant FEE_PERCENT = 5;
    /// Seconds between the last bet and the drand number. GIWA's blocks run about one second behind real time, and up
    /// to three and a half in a measurement of 25 minutes. The number must not be out while bets are still possible.
    uint256 public constant DRAW_DELAY = 8;
    uint256 public constant RETURN_AFTER = 2 hours;
    uint256 public constant BONANZA_ODDS = 20;
    uint256 public constant BOX_ROUNDS = 10;
    uint256 public constant BOXES_PER_DAY = 3;

    uint256 private constant UNIT = 1 gwei; // bets are whole gwei, so that one fits into a storage slot
    /// bets paid inside draw(); a bigger round is finished with pay()
    uint256 private constant PAY_NOW = 60;

    enum State { Open, Drawn, Returned, TakenBack }

    struct Bet {
        address player;
        uint64 each;            // gwei on each of its tiles
        uint32 tiles;           // one bit per tile, tile 1 first
    }

    struct Round {
        uint40 startedAt;       // time of the first bet
        uint40 closeAt;         // 0 while it waits for a second player
        uint64 drandRound;
        State state;
        uint8 tile;
        bool bonanza;
        bool matched;           // the rule against tiny bets taking big ones applies
        uint8 keep;             // percent of the fee that is for GiwaBets
        uint32 players;
        uint32 paid;            // bets already paid out, in the order they were placed
        uint64 prize;           // gwei the winning tile gets on top of its own, after the fee
        uint64 extra;           // gwei of that from the Bonanza pot
        bytes32 random;
        uint64[30] onTile;      // gwei
        Bet[] bets;
    }

    struct Box {
        uint32 opened;
        uint32 day;             // UTC day of the last one, and how many were opened on it
        uint32 today;
    }

    /* what the views return, amounts in wei */
    struct RoundView {
        uint256 id;
        uint256 startedAt;
        uint256 closeAt;
        uint256 drandRound;
        State state;
        uint256 tile;
        bool bonanza;
        bool matched;
        uint256 players;
        uint256 bets;
        uint256 unpaid;
        uint256 prize;
        uint256 extra;
        bytes32 random;
        uint256[30] onTile;
    }
    struct BetView {
        address player;
        uint256 each;
        uint256 tiles;
        uint256 back;           // what it gets, once the round is over
    }
    struct Info {
        uint256 open;           // the round that takes bets
        uint256 time;
        uint256 roundSeconds;
        uint256 minBet;
        uint256 bonanzaPot;
        uint256 fees;
        uint256 keepPercent;
        bool matched;
        bool paused;
    }

    IPoints public immutable gbp;
    address public owner;

    uint256 public roundSeconds = 60;
    uint256 public minBet = 0.001 ether;
    /// how much of the 5% is for GiwaBets; the rest goes into the Bonanza pot
    uint256 public keepPercent = 50;
    bool public matched = true;
    bool public paused;

    uint256 public bonanzaPot;
    uint256 public fees;
    /// ETH a wallet didn't accept when it was sent; claim() sends it again
    mapping(address => uint256) public owed;

    uint256 private current = 1;
    mapping(uint256 => Round) private rounds;
    mapping(uint256 => mapping(address => bool)) public isIn;
    mapping(address => uint32[]) private roundsOf;
    mapping(address => Box) private boxes;
    uint256 private busy = 1;

    event BetPlaced(uint256 indexed round, address indexed player, uint256 tiles, uint256 each);
    event RoundStarted(uint256 indexed round, uint256 closeAt, uint256 drandRound);
    event RoundDrawn(uint256 indexed round, uint256 tile, bytes32 random, uint256 prize, bool bonanza);
    event RoundReturned(uint256 indexed round);
    event BetTakenBack(uint256 indexed round, address indexed player);
    event Paid(uint256 indexed round, address indexed player, uint256 amount);
    event BoxOpened(address indexed player, uint256 number, uint256 rarity, uint256 points);
    event PotFilled(address indexed from, uint256 amount);
    event RulesChanged(uint256 roundSeconds, uint256 minBet, uint256 keepPercent, bool matched);
    event Paused(bool on);
    event OwnerChanged(address indexed from, address indexed to);

    modifier onlyOwner() {
        require(msg.sender == owner, "not owner");
        _;
    }
    modifier oneAtATime() {
        require(busy == 1, "busy");
        busy = 2;
        _;
        busy = 1;
    }

    /// @param owner_ gets the fees and may change the rules. Whoever deploys this has no rights.
    constructor(IPoints gbp_, address owner_) {
        require(owner_ != address(0), "zero address");
        gbp = gbp_;
        owner = owner_;
    }

    /* ------------------------------------------------------------- playing */

    /// @notice The round that takes bets now. It may not have any yet.
    function openRound() public view returns (uint256) {
        uint256 closeAt = rounds[current].closeAt;
        return closeAt != 0 && block.timestamp >= closeAt ? current + 1 : current;
    }

    /// @notice Bets the same amount on every tile in `tiles`. Bit 0 is tile 1, bit 29 is tile 30.
    /// @param round the round it is meant for, so a bet that comes too late doesn't end up in the next one
    function bet(uint256 round, uint256 tiles) external payable oneAtATime {
        require(!paused, "paused");
        require(round == openRound(), "round closed");
        require(tiles != 0 && tiles < 1 << TILES, "pick tiles from 1 to 30");
        uint256 count;
        for (uint256 b = tiles; b != 0; b &= b - 1) count++;
        uint256 each = msg.value / count;
        require(each * count == msg.value && each % UNIT == 0, "uneven amount");
        require(each >= minBet, "less than the minimum");
        each /= UNIT;
        require(each <= type(uint64).max / 1e6, "too much");

        if (round != current) current = round;
        Round storage r = rounds[round];
        if (r.startedAt == 0) {
            r.startedAt = uint40(block.timestamp);
            r.matched = matched;
            r.keep = uint8(keepPercent);
        }
        if (!isIn[round][msg.sender]) {
            isIn[round][msg.sender] = true;
            roundsOf[msg.sender].push(uint32(round));
            if (++r.players == 2) {
                uint256 closeAt = block.timestamp + roundSeconds;
                r.closeAt = uint40(closeAt);
                r.drandRound = uint64(Drand.roundAt(closeAt + DRAW_DELAY));
                emit RoundStarted(round, closeAt, r.drandRound);
            }
        }
        for (uint256 t = 0; t < TILES; t++) if (tiles >> t & 1 == 1) r.onTile[t] += uint64(each);
        r.bets.push(Bet(msg.sender, uint64(each), uint32(tiles)));
        emit BetPlaced(round, msg.sender, tiles, each * UNIT);
    }

    /// @notice Takes everything back while nobody else is in the round.
    function takeBack(uint256 round) external oneAtATime {
        Round storage r = rounds[round];
        require(isIn[round][msg.sender] && r.state == State.Open, "you have no bet in it");
        require(r.players == 1, "somebody else is in");
        r.state = State.TakenBack;
        current = round + 1;
        roundsOf[msg.sender].pop();
        emit BetTakenBack(round, msg.sender);
        _pay(round, PAY_NOW);
    }

    /// @notice Decides a round with drand's number. Anyone can call it: the signature is on
    ///         https://api.drand.sh/52db9ba70e0cc0f6eaf7803dd07447a1f5477735fd3f661792ba94600c84e971/public/<drandRound>
    function draw(uint256 round, bytes calldata signature) external oneAtATime {
        Round storage r = rounds[round];
        require(r.closeAt != 0 && block.timestamp >= r.closeAt, "not closed yet");
        require(r.state == State.Open, "already over");
        // never both: or a loser could return a round that a winner could still draw
        require(block.timestamp <= uint256(r.closeAt) + RETURN_AFTER, "too late, it goes back");
        bytes32 random = Drand.check(r.drandRound, signature);
        uint256 tile = uint256(random) % TILES;
        r.state = State.Drawn;
        r.random = random;
        r.tile = uint8(tile + 1);

        uint256 prize;
        uint256 own = r.onTile[tile];
        if (own > 0) {
            uint256 won;
            for (uint256 t = 0; t < TILES; t++) if (t != tile) won += _loses(r, t, own);
            uint256 fee = won * FEE_PERCENT / 100;
            uint256 keep = fee * r.keep / 100;
            fees += keep * UNIT;
            bonanzaPot += (fee - keep) * UNIT;
            prize = won - fee;
            if (won > 0 && uint256(sha256(abi.encodePacked(random, "bonanza"))) % BONANZA_ODDS == 0) {
                uint256 extra = bonanzaPot / UNIT < won ? bonanzaPot / UNIT : won;
                bonanzaPot -= extra * UNIT;
                r.bonanza = true;
                r.extra = uint64(extra);
                prize += extra;
            }
            r.prize = uint64(prize);
        }
        emit RoundDrawn(round, tile + 1, random, prize * UNIT, r.bonanza);
        _pay(round, PAY_NOW);
    }

    /// @notice Gives everything back if a round wasn't drawn for two hours. Anyone can call it.
    function giveBack(uint256 round) external oneAtATime {
        Round storage r = rounds[round];
        require(r.closeAt != 0 && r.state == State.Open, "nothing to return");
        require(block.timestamp > uint256(r.closeAt) + RETURN_AFTER, "it can still be drawn");
        r.state = State.Returned;
        r.random = keccak256(abi.encode(blockhash(block.number - 1), round)); // only for the boxes
        emit RoundReturned(round);
        _pay(round, PAY_NOW);
    }

    /// @notice Pays the next `max` bets of a round that is over. Anyone can call it.
    function pay(uint256 round, uint256 max) external oneAtATime {
        require(rounds[round].state != State.Open, "not over yet");
        _pay(round, max);
    }

    /// @notice Sends ETH that your wallet didn't accept the first time.
    function claim(address payable to) external oneAtATime {
        uint256 amount = owed[msg.sender];
        require(amount > 0, "nothing to claim");
        owed[msg.sender] = 0;
        (bool ok, ) = to.call{value: amount}("");
        require(ok, "not accepted");
    }

    /* -------------------------------------------------------------- payouts */

    /// What a losing tile loses to a winning tile that has `own` on it.
    function _loses(Round storage r, uint256 t, uint256 own) private view returns (uint256) {
        uint256 has = r.onTile[t];
        return r.matched && has > own ? own : has;
    }

    /// For every tile, the gwei that all its bets together get.
    function _shares(Round storage r) private view returns (uint256[30] memory get, uint256[30] memory has) {
        uint256 own = r.state == State.Drawn ? r.onTile[r.tile - 1] : 0;
        for (uint256 t = 0; t < TILES; t++) {
            has[t] = r.onTile[t];
            get[t] = own == 0 ? has[t] : t + 1 == r.tile ? own + r.prize : has[t] - _loses(r, t, own);
        }
    }

    function _back(Bet memory b, uint256[30] memory get, uint256[30] memory has) private pure returns (uint256 amount) {
        for (uint256 t = 0; t < TILES; t++) if (b.tiles >> t & 1 == 1) amount += uint256(b.each) * UNIT * get[t] / has[t];
    }

    function _pay(uint256 round, uint256 max) private {
        Round storage r = rounds[round];
        uint256 i = r.paid;
        uint256 left = r.bets.length - i;
        uint256 end = i + (max < left ? max : left);
        if (i == end) return;
        r.paid = uint32(end);
        (uint256[30] memory get, uint256[30] memory has) = _shares(r);
        for (; i < end; i++) {
            Bet memory b = r.bets[i];
            uint256 amount = _back(b, get, has);
            if (amount == 0) continue;
            // enough gas for any wallet, not enough for one that wants to make trouble; whoever called this can't hold it back
            require(gasleft() > 60_000, "more gas");
            (bool ok, ) = b.player.call{value: amount, gas: 50_000}("");
            if (!ok) owed[b.player] += amount;
            emit Paid(round, b.player, amount);
        }
    }

    /* -------------------------------------------------------- mystery boxes */

    /// @notice Opens the next box. What is in it was settled by the random number of the round that earned it.
    function openBox() external returns (uint256 rarity, uint256 points) {
        Box memory box = boxes[msg.sender];
        uint32[] storage mine = roundsOf[msg.sender];
        uint256 last = (uint256(box.opened) + 1) * BOX_ROUNDS;
        require(mine.length >= last, "no box yet");
        Round storage r = rounds[mine[last - 1]];
        require(r.state != State.Open, "wait for the round to end");
        uint32 day = uint32(block.timestamp / 1 days);
        if (box.day != day) (box.day, box.today) = (day, 0);
        require(++box.today <= BOXES_PER_DAY, "no more boxes today");
        box.opened++;
        boxes[msg.sender] = box;

        uint256 n = uint256(keccak256(abi.encode(r.random, msg.sender, box.opened)));
        uint256 luck = n % 100;
        (uint256 low, uint256 high) = (5, 20);                        // 60%: common
        if (luck >= 98) (rarity, low, high) = (3, 200, 500);          //  2%: legendary
        else if (luck >= 88) (rarity, low, high) = (2, 75, 150);      // 10%: epic
        else if (luck >= 60) (rarity, low, high) = (1, 25, 60);       // 28%: rare
        points = low + (n >> 128) % (high - low + 1);
        gbp.give(msg.sender, points * 1e18);
        emit BoxOpened(msg.sender, box.opened, rarity, points);
    }

    /// @notice Rounds played, boxes opened so far, boxes that can be opened now, boxes opened today.
    function boxesOf(address player) external view returns (uint256 played, uint256 opened, uint256 ready, uint256 today) {
        Box memory box = boxes[player];
        uint32[] storage mine = roundsOf[player];
        played = mine.length;
        opened = box.opened;
        today = box.day == block.timestamp / 1 days ? box.today : 0;
        ready = played / BOX_ROUNDS - opened;
        if (ready > 0 && rounds[mine[(opened + ready) * BOX_ROUNDS - 1]].state == State.Open) ready--;
        if (ready > BOXES_PER_DAY - today) ready = BOXES_PER_DAY - today;
    }

    /* ---------------------------------------------------------------- views */

    function info() external view returns (Info memory) {
        return Info(openRound(), block.timestamp, roundSeconds, minBet, bonanzaPot, fees, keepPercent, matched, paused);
    }

    function getRound(uint256 id) public view returns (RoundView memory v) {
        Round storage r = rounds[id];
        v.id = id;
        v.startedAt = r.startedAt;
        v.closeAt = r.closeAt;
        v.drandRound = r.drandRound;
        v.state = r.state;
        v.tile = r.tile;
        v.bonanza = r.bonanza;
        v.matched = r.startedAt == 0 ? matched : r.matched;
        v.players = r.players;
        v.bets = r.bets.length;
        v.unpaid = r.state == State.Open ? 0 : v.bets - r.paid;
        v.prize = uint256(r.prize) * UNIT;
        v.extra = uint256(r.extra) * UNIT;
        v.random = r.random;
        for (uint256 t = 0; t < TILES; t++) v.onTile[t] = uint256(r.onTile[t]) * UNIT;
    }

    /// @notice The `count` newest rounds from `from` down. 0 starts with the one that takes bets.
    function roundsFrom(uint256 from, uint256 count) external view returns (RoundView[] memory list) {
        if (from == 0) from = openRound();
        if (count > from) count = from;
        list = new RoundView[](count);
        for (uint256 i = 0; i < count; i++) list[i] = getRound(from - i);
    }

    /// @notice One round's bets in the order they were placed.
    function betsOf(uint256 round, uint256 skip, uint256 count) external view returns (BetView[] memory list) {
        Round storage r = rounds[round];
        uint256 n = r.bets.length;
        count = skip >= n ? 0 : count < n - skip ? count : n - skip;
        list = new BetView[](count);
        (uint256[30] memory get, uint256[30] memory has) = _shares(r);
        for (uint256 i = 0; i < count; i++) {
            Bet memory b = r.bets[skip + i];
            list[i] = BetView(b.player, uint256(b.each) * UNIT, b.tiles, r.state == State.Open ? 0 : _back(b, get, has));
        }
    }

    /// @notice What one player has on each tile of a round, and what came back once it is over.
    function playerIn(uint256 round, address player) external view returns (uint256[30] memory staked, uint256 back) {
        Round storage r = rounds[round];
        (uint256[30] memory get, uint256[30] memory has) = _shares(r);
        for (uint256 i = 0; i < r.bets.length; i++) {
            Bet memory b = r.bets[i];
            if (b.player != player) continue;
            for (uint256 t = 0; t < TILES; t++) if (b.tiles >> t & 1 == 1) staked[t] += uint256(b.each) * UNIT;
            if (r.state != State.Open) back += _back(b, get, has);
        }
    }

    /// @notice The rounds a player was in, newest first.
    function roundsOfPlayer(address player, uint256 skip, uint256 count) external view returns (uint256[] memory list) {
        uint32[] storage mine = roundsOf[player];
        uint256 n = mine.length;
        count = skip >= n ? 0 : count < n - skip ? count : n - skip;
        list = new uint256[](count);
        for (uint256 i = 0; i < count; i++) list[i] = mine[n - 1 - skip - i];
    }

    /* ---------------------------------------------------------------- owner */

    /// @notice How a round pays is fixed with its first bet, its end and its drand number when the second player joins.
    ///         So new rules only count for later rounds, apart from the smallest bet, which counts for all new bets.
    function setRules(uint256 roundSeconds_, uint256 minBet_, uint256 keepPercent_, bool matched_) external onlyOwner {
        require(roundSeconds_ >= 20 && roundSeconds_ <= 1 days, "20 seconds to a day");
        require(minBet_ >= UNIT && minBet_ % UNIT == 0, "whole gwei");
        require(keepPercent_ <= 100, "percent");
        (roundSeconds, minBet, keepPercent, matched) = (roundSeconds_, minBet_, keepPercent_, matched_);
        emit RulesChanged(roundSeconds_, minBet_, keepPercent_, matched_);
    }

    /// @notice Stops new bets. Rounds that are running are still drawn and paid.
    function setPaused(bool on) external onlyOwner {
        paused = on;
        emit Paused(on);
    }

    /// @notice Anyone can add to the Bonanza pot.
    function fillPot() external payable {
        bonanzaPot += msg.value;
        emit PotFilled(msg.sender, msg.value);
    }

    /// @notice The owner can take the fees, and nothing else.
    function takeFees(address payable to) external onlyOwner oneAtATime {
        uint256 amount = fees;
        fees = 0;
        (bool ok, ) = to.call{value: amount}("");
        require(ok, "not accepted");
    }

    function transferOwnership(address to) external onlyOwner {
        require(to != address(0), "zero address");
        emit OwnerChanged(owner, to);
        owner = to;
    }
}
