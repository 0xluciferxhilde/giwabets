// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

interface ICoin {
    function give(address to, uint256 amount) external;
    function take(address from, uint256 amount) external;
}

/// @title GiwaBets, eight questions about one GIWA block
/// @notice Every bet is 1 GBETS and there is no fee. A right answer pays as many GBETS as there are equally likely
///         answers: 2 where there are two sides, 16 for a hex digit, 100 for a number from 0 to 99. The contract pays
///         it, so nobody has to bet on the other side. Every bet also earns 10 GBP, won or lost. A wallet can bet
///         once per game in every round.
///
///  - The block that decides a round is fixed when the round opens: the one made at `settleAt`.
///  - Betting closes by itself at `lockAt`.
///  - Results come from that block's hash and are worked out here. The two exceptions are the number of
///    transactions and the gas used, which a contract can't read: the engine reports them, and anyone can
///    compare them with the block on the explorer.
///  - The lines for those two are set when a round opens and never change.
///  - A round that wasn't settled while the chain still knew its block's hash (8,191 blocks, a bit over two hours)
///    can't be settled any more. Anyone can then call refund() and every bet goes back.
contract GiwaBetsGames {
    /* games, in the order used everywhere below */
    uint256 private constant COIN_FLIP = 0;     // 1 even, 2 odd
    uint256 private constant HI_LO = 1;         // 1 low (last hex digit 0-7), 2 high (8-f)
    uint256 private constant TXN = 2;           // 1 over, 2 under
    uint256 private constant GAS = 3;           // 1 over, 2 under
    uint256 private constant DIGIT = 4;         // last hex digit, 0-15
    uint256 private constant NUMBER = 5;        // hash mod 100
    uint256 private constant CLOSEST = 6;       // within 62 of hash mod 1000, counted round the corner: 125 of 1000
    uint256 private constant PERFECT_BLOCK = 7; // the round's block + hash mod 50
    uint256 private constant GAMES = 8;
    uint256 private constant REACH = 62;
    uint256 private constant SPAN = 50;

    uint256 public constant STAKE = 1e18;
    uint256 public constant POINTS = 10e18;

    /// EIP-2935: hashes of the last 8,191 blocks (BLOCKHASH alone only reaches 256 back)
    address private constant HISTORY = 0x0000F90827F1C53a10cb7A02335B175320002935;
    uint256 private constant HISTORY_BLOCKS = 8191;
    /// bets paid inside settle(); a bigger round is finished with pay()
    uint256 private constant PAY_NOW = 200;

    enum State { Open, Settled, Refunded }

    struct Round {
        uint40 lockAt;
        uint40 settleAt;
        uint48 target;          // number of the deciding block
        uint32 txLine;
        uint64 gasLine;
        State state;
        uint32 txCount;
        uint64 gasUsed;
        uint32 paid;            // bets already paid out, in the order they were placed
        bytes32 hash;
        uint256 counts;         // 12 counters of 20 bits: bets per game, then bets on side 1 of the first four games
        uint32[] bets;
    }

    struct Bet {
        address player;
        uint32 round;
        uint8 game;
        uint16 pick;            // Perfect Block: how many blocks after the round's block
        uint40 placedAt;
    }

    struct Player {
        uint32 bets;
        uint32 wins;
        uint32 day;             // the UTC day of the last bet, and how many bets it has had
        uint32 today;
        uint128 won;            // GBETS paid out for winning bets
    }

    /* what the views return */
    struct RoundView {
        uint256 id;
        uint256 lockAt;
        uint256 settleAt;
        uint256 target;
        State state;
        uint256 txLine;
        uint256 gasLine;
        bytes32 hash;
        uint256 txCount;
        uint256 gasUsed;
        uint256[8] results;     // per game; empty until settled
        uint256[8] bets;        // per game
        uint256[4] firstSide;   // bets on side 1 of the two-sided games
    }
    struct BetView {
        uint256 number;         // bets are numbered from 1
        address player;
        uint256 round;
        uint256 game;
        uint256 pick;
        uint256 placedAt;
        uint256 settleAt;
        uint256 target;
        uint256 line;           // Txn and Gas only
        State state;            // of the round
        uint256 result;
        uint256 payout;         // GBETS; 0 for a lost bet
    }

    ICoin public immutable gbets;
    ICoin public immutable gbp;
    address public owner;
    /// the wallet that opens and settles rounds
    address public engine;
    /// how many bets a day earn a wallet GBP; 0 means all of them
    uint256 public pointBetsPerDay;

    uint256 public roundCount;
    /// lock time => round, so one lock time can never get two rounds
    mapping(uint256 => uint256) public roundAt;
    mapping(uint256 => Round) private rounds;
    Bet[] private allBets;
    mapping(address => uint32[]) private betsOf;
    /// round => player => one bit per game: one bet per game and round
    mapping(uint256 => mapping(address => uint256)) private placed;
    mapping(address => Player) public players;
    address[] private playerList;

    event RoundOpened(uint256 indexed round, uint256 lockAt, uint256 settleAt, uint256 target, uint256 txLine, uint256 gasLine);
    event BetPlaced(uint256 indexed round, address indexed player, uint256 game, uint256 pick);
    event RoundSettled(uint256 indexed round, uint256 target, bytes32 hash, uint256 txCount, uint256 gasUsed);
    event RoundRefunded(uint256 indexed round);
    event BetPaid(uint256 indexed round, address indexed player, uint256 game, uint256 amount);
    event PointBetsPerDayChanged(uint256 bets);
    event EngineChanged(address indexed engine);
    event OwnerChanged(address indexed from, address indexed to);

    modifier onlyOwner() {
        require(msg.sender == owner, "not owner");
        _;
    }
    modifier onlyEngine() {
        require(msg.sender == engine, "not engine");
        _;
    }

    constructor(ICoin gbets_, ICoin gbp_) {
        gbets = gbets_;
        gbp = gbp_;
        owner = msg.sender;
        engine = msg.sender;
    }

    /* ------------------------------------------------------------- rounds */

    function openRound(uint256 lockAt, uint256 settleAt, uint256 txLine, uint256 gasLine) external onlyEngine returns (uint256 id) {
        require(block.timestamp < lockAt && lockAt < settleAt && settleAt <= block.timestamp + 1 days, "bad times");
        require(roundAt[lockAt] == 0, "round exists");
        require(txLine > 0 && txLine <= type(uint32).max && gasLine > 0 && gasLine <= type(uint64).max, "bad lines");
        id = ++roundCount;
        roundAt[lockAt] = id;
        Round storage r = rounds[id];
        r.lockAt = uint40(lockAt);
        r.settleAt = uint40(settleAt);
        // GIWA makes exactly one block a second, so the block made at settleAt is known now
        r.target = uint48(block.number + (settleAt - block.timestamp));
        r.txLine = uint32(txLine);
        r.gasLine = uint64(gasLine);
        emit RoundOpened(id, lockAt, settleAt, r.target, txLine, gasLine);
    }

    /// @notice Bets 1 GBETS on one answer. Perfect Block takes the number of the block you pick.
    function bet(uint256 round, uint256 game, uint256 pick) external {
        Round storage r = rounds[round];
        require(r.lockAt != 0, "round not found");
        // the second check only matters if the chain's block time ever changes
        require(block.timestamp < r.lockAt && block.number < r.target, "round locked");
        require(game < GAMES, "no such game");
        if (game == PERFECT_BLOCK) {
            require(pick >= r.target && pick < uint256(r.target) + SPAN, "invalid pick");
            pick -= r.target;
        } else {
            require(game == DIGIT ? pick < 16 : game == NUMBER ? pick < 100 : game == CLOSEST ? pick < 1000 : pick == 1 || pick == 2, "invalid pick");
        }
        uint256 mine = placed[round][msg.sender];
        require(mine & (1 << game) == 0, "already bet on this");
        placed[round][msg.sender] = mine | (1 << game);

        gbets.take(msg.sender, STAKE);

        uint32 number = uint32(allBets.length);
        allBets.push(Bet({player: msg.sender, round: uint32(round), game: uint8(game), pick: uint16(pick), placedAt: uint40(block.timestamp)}));
        r.bets.push(number);
        betsOf[msg.sender].push(number);
        uint256 add = 1 << (game * 20);
        if (game < 4 && pick == 1) add += 1 << ((GAMES + game) * 20);
        r.counts += add;

        Player memory p = players[msg.sender];
        if (p.bets++ == 0) playerList.push(msg.sender);
        uint32 day = uint32(block.timestamp / 1 days);
        p.today = p.day == day ? p.today + 1 : 1;
        p.day = day;
        players[msg.sender] = p;

        emit BetPlaced(round, msg.sender, game, game == PERFECT_BLOCK ? pick + r.target : pick);
        if (pointBetsPerDay == 0 || p.today <= pointBetsPerDay) gbp.give(msg.sender, POINTS);
    }

    /// @param blockHash hash of the block the two numbers were read from; it has to be the round's block
    function settle(uint256 round, bytes32 blockHash, uint256 txCount, uint256 gasUsed) external onlyEngine {
        Round storage r = rounds[round];
        require(r.lockAt != 0, "round not found");
        require(r.state == State.Open, "already settled");
        require(block.number > r.target, "too early");
        require(blockHash != bytes32(0) && hashOf(r.target) == blockHash, "wrong block hash");
        r.state = State.Settled;
        r.hash = blockHash;
        r.txCount = uint32(txCount);
        r.gasUsed = uint64(gasUsed);
        emit RoundSettled(round, r.target, blockHash, txCount, gasUsed);
        _pay(round, PAY_NOW);
    }

    /// @notice Gives every bet back once a round can't be settled any more. Anyone can call it.
    function refund(uint256 round) external {
        Round storage r = rounds[round];
        require(r.lockAt != 0, "round not found");
        require(r.state == State.Open, "already settled");
        require(block.number > uint256(r.target) + HISTORY_BLOCKS, "can still be settled");
        r.state = State.Refunded;
        emit RoundRefunded(round);
        _pay(round, PAY_NOW);
    }

    /// @notice Pays the next `max` bets of a settled round with many bets. Anyone can call it.
    function pay(uint256 round, uint256 max) external {
        require(rounds[round].state != State.Open, "not settled");
        _pay(round, max);
    }

    function _pay(uint256 round, uint256 max) private {
        Round storage r = rounds[round];
        uint256 i = r.paid;
        uint256 left = r.bets.length - i;
        uint256 end = i + (max < left ? max : left);
        r.paid = uint32(end);
        uint256[8] memory results = _results(r);
        for (; i < end; i++) {
            Bet memory b = allBets[r.bets[i]];
            uint256 amount = _payout(r.state, b.game, b.pick, results);
            if (amount == 0) continue;
            if (r.state == State.Settled) {
                Player storage p = players[b.player];
                p.wins++;
                p.won += uint128(amount);
            }
            gbets.give(b.player, amount);
            emit BetPaid(round, b.player, b.game, amount);
        }
    }

    /* -------------------------------------------------------------- rules */

    /// @notice What a right answer pays, in GBETS for each GBETS staked: one over the chance of being right.
    function multipleOf(uint256 game) public pure returns (uint256) {
        if (game == DIGIT) return 16;
        if (game == NUMBER) return 100;
        if (game == CLOSEST) return 8;
        if (game == PERFECT_BLOCK) return SPAN;
        return 2;
    }

    function _results(Round storage r) private view returns (uint256[8] memory a) {
        if (r.state != State.Settled) return a;
        uint256 h = uint256(r.hash);
        a[COIN_FLIP] = h % 2 == 0 ? 1 : 2;
        a[HI_LO] = h % 16 < 8 ? 1 : 2;
        a[TXN] = r.txCount > r.txLine ? 1 : 2;
        a[GAS] = r.gasUsed > r.gasLine ? 1 : 2;
        a[DIGIT] = h % 16;
        a[NUMBER] = h % 100;
        a[CLOSEST] = h % 1000;
        a[PERFECT_BLOCK] = h % SPAN;
    }

    function _payout(State state, uint256 game, uint256 pick, uint256[8] memory results) private pure returns (uint256) {
        if (state == State.Refunded) return STAKE;
        if (state == State.Open) return 0;
        uint256 result = results[game];
        bool right = pick == result;
        if (game == CLOSEST) {
            uint256 d = pick > result ? pick - result : result - pick;
            right = d <= REACH || d >= 1000 - REACH; // 999 and 0 are neighbours
        }
        return right ? multipleOf(game) * STAKE : 0;
    }

    /// @notice Hash of a recent block, or zero once the chain has forgotten it.
    function hashOf(uint256 number) public view returns (bytes32 h) {
        h = blockhash(number);
        if (h == bytes32(0) && number < block.number) {
            (bool ok, bytes memory out) = HISTORY.staticcall(abi.encode(number));
            if (ok && out.length == 32) h = abi.decode(out, (bytes32));
        }
    }

    /* -------------------------------------------------------------- views */

    function getRound(uint256 id) public view returns (RoundView memory v) {
        Round storage r = rounds[id];
        if (r.lockAt == 0) return v;
        v.id = id;
        v.lockAt = r.lockAt;
        v.settleAt = r.settleAt;
        v.target = r.target;
        v.state = r.state;
        v.txLine = r.txLine;
        v.gasLine = r.gasLine;
        v.hash = r.hash;
        v.txCount = r.txCount;
        v.gasUsed = r.gasUsed;
        if (r.state == State.Settled) {
            v.results = _results(r);
            v.results[PERFECT_BLOCK] += r.target;
        }
        for (uint256 g = 0; g < GAMES; g++) v.bets[g] = (r.counts >> (g * 20)) & 0xFFFFF;
        for (uint256 g = 0; g < 4; g++) v.firstSide[g] = (r.counts >> ((GAMES + g) * 20)) & 0xFFFFF;
    }

    /// @notice The `count` newest rounds, newest first.
    function latestRounds(uint256 count) external view returns (RoundView[] memory list) {
        uint256 n = roundCount;
        if (count > n) count = n;
        list = new RoundView[](count);
        for (uint256 i = 0; i < count; i++) list[i] = getRound(n - i);
    }

    function betCount() external view returns (uint256) {
        return allBets.length;
    }

    function playerCount() external view returns (uint256) {
        return playerList.length;
    }

    /// @notice Bets of a settled round that still have to be paid with pay().
    function unpaid(uint256 round) external view returns (uint256) {
        Round storage r = rounds[round];
        return r.state == State.Open ? 0 : r.bets.length - r.paid;
    }

    /// @notice Which games a player has already bet on in a round, one bit per game.
    function placedBy(uint256 round, address player) external view returns (uint256) {
        return placed[round][player];
    }

    /// @notice Bets of everyone, newest first.
    function latestBets(uint256 skip, uint256 count) external view returns (BetView[] memory list) {
        uint256 n = allBets.length;
        count = _page(n, skip, count);
        list = new BetView[](count);
        for (uint256 i = 0; i < count; i++) list[i] = _betView(n - 1 - skip - i);
    }

    /// @notice One player's bets, newest first.
    function betsOfPlayer(address player, uint256 skip, uint256 count) external view returns (BetView[] memory list) {
        uint32[] storage mine = betsOf[player];
        uint256 n = mine.length;
        count = _page(n, skip, count);
        list = new BetView[](count);
        for (uint256 i = 0; i < count; i++) list[i] = _betView(mine[n - 1 - skip - i]);
    }

    /// @notice One round's bets, newest first.
    function betsOfRound(uint256 round, uint256 skip, uint256 count) external view returns (BetView[] memory list) {
        uint32[] storage its = rounds[round].bets;
        uint256 n = its.length;
        count = _page(n, skip, count);
        list = new BetView[](count);
        for (uint256 i = 0; i < count; i++) list[i] = _betView(its[n - 1 - skip - i]);
    }

    /// @notice Players in the order of their first bet, with their totals: enough to build a leaderboard.
    function playersFrom(uint256 from, uint256 count) external view returns (address[] memory who, Player[] memory totals) {
        uint256 n = playerList.length;
        count = from >= n ? 0 : count < n - from ? count : n - from;
        who = new address[](count);
        totals = new Player[](count);
        for (uint256 i = 0; i < count; i++) {
            who[i] = playerList[from + i];
            totals[i] = players[who[i]];
        }
    }

    function _page(uint256 n, uint256 skip, uint256 count) private pure returns (uint256) {
        return skip >= n ? 0 : count < n - skip ? count : n - skip;
    }

    function _betView(uint256 index) private view returns (BetView memory v) {
        Bet storage b = allBets[index];
        Round storage r = rounds[b.round];
        v.number = index + 1;
        v.player = b.player;
        v.round = b.round;
        v.game = b.game;
        v.pick = b.pick;
        v.placedAt = b.placedAt;
        v.settleAt = r.settleAt;
        v.target = r.target;
        v.line = b.game == TXN ? r.txLine : b.game == GAS ? r.gasLine : 0;
        v.state = r.state;
        uint256[8] memory results = _results(r);
        v.result = results[b.game];
        v.payout = _payout(r.state, b.game, b.pick, results);
        if (b.game == PERFECT_BLOCK) {
            v.pick += r.target;
            if (r.state == State.Settled) v.result += r.target;
        }
    }

    /* -------------------------------------------------------------- owner */

    function setPointBetsPerDay(uint256 bets) external onlyOwner {
        pointBetsPerDay = bets;
        emit PointBetsPerDayChanged(bets);
    }

    function setEngine(address to) external onlyOwner {
        require(to != address(0), "zero address");
        engine = to;
        emit EngineChanged(to);
    }

    function transferOwnership(address to) external onlyOwner {
        require(to != address(0), "zero address");
        emit OwnerChanged(owner, to);
        owner = to;
    }
}
