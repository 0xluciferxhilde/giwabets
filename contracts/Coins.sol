// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/// @title The two balances of GiwaBets: GBETS to bet with, GBP for the leaderboard
/// @notice Both are free and stay in the wallet that got them. They can't be bought, sold or sent, and they
///         can't be turned into money. Wallets and explorers can read them like any other token.
abstract contract Coin {
    string public name;
    string public symbol;
    uint8 public constant decimals = 18;
    uint256 public totalSupply;
    mapping(address => uint256) public balanceOf;

    address public owner;
    /// contracts that may give and take this coin: the games now, others (an NFT, staking) if they are added later
    mapping(address => bool) public allowed;

    event Transfer(address indexed from, address indexed to, uint256 value);
    event Allowed(address indexed account, bool on);
    event OwnerChanged(address indexed from, address indexed to);

    modifier onlyOwner() {
        require(msg.sender == owner, "not owner");
        _;
    }
    modifier onlyAllowed() {
        require(allowed[msg.sender], "not allowed");
        _;
    }

    constructor(string memory name_, string memory symbol_) {
        name = name_;
        symbol = symbol_;
        owner = msg.sender;
    }

    function give(address to, uint256 amount) external onlyAllowed {
        _give(to, amount);
    }

    function take(address from, uint256 amount) external onlyAllowed {
        uint256 has = balanceOf[from];
        require(has >= amount, string.concat("not enough ", symbol));
        unchecked { balanceOf[from] = has - amount; }
        totalSupply -= amount;
        emit Transfer(from, address(0), amount);
    }

    function _give(address to, uint256 amount) internal virtual {
        balanceOf[to] += amount;
        totalSupply += amount;
        emit Transfer(address(0), to, amount);
    }

    function setAllowed(address account, bool on) external onlyOwner {
        allowed[account] = on;
        emit Allowed(account, on);
    }

    function transferOwnership(address to) external onlyOwner {
        require(to != address(0), "zero address");
        emit OwnerChanged(owner, to);
        owner = to;
    }

    /* A token interface has these; a coin that stays where it is says no. */
    function transfer(address, uint256) external pure returns (bool) { revert("can't be sent"); }
    function transferFrom(address, address, uint256) external pure returns (bool) { revert("can't be sent"); }
    function approve(address, uint256) external pure returns (bool) { revert("can't be sent"); }
    function allowance(address, address) external pure returns (uint256) { return 0; }
}

/// @notice The coin every bet is made with. Each wallet mints 10,000 for free, once.
contract GBETS is Coin("GiwaBets Coin", "GBETS") {
    uint256 public constant FREE_MINT = 10_000e18;
    /// ETH a wallet has to hold to mint. It is only looked at and stays where it is.
    uint256 public minEth = 0.1 ether;
    /// only wallets that send the transaction themselves can mint, so one contract can't mint for thousands
    bool public walletsOnly = true;
    /// when a wallet minted, 0 if it hasn't
    mapping(address => uint256) public mintedAt;
    address[] private list;

    event FreeMint(address indexed player, uint256 amount, uint256 number);
    event MintRulesChanged(uint256 minEth, bool walletsOnly);

    function mint() external {
        require(mintedAt[msg.sender] == 0, "already minted");
        require(!walletsOnly || msg.sender == tx.origin, "wallets only");
        // the gas for this transaction has already left the balance, so a wallet with exactly minEth gets 1% room
        require(msg.sender.balance >= minEth - minEth / 100, "not enough ETH");
        mintedAt[msg.sender] = block.timestamp;
        list.push(msg.sender);
        emit FreeMint(msg.sender, FREE_MINT, list.length);
        _give(msg.sender, FREE_MINT);
    }

    /// @notice How many wallets have minted. Free GBETS so far = this * 10,000.
    function minters() external view returns (uint256) {
        return list.length;
    }

    /// @notice The newest mints first.
    function latestMints(uint256 count) external view returns (address[] memory who, uint256[] memory times) {
        uint256 n = list.length;
        if (count > n) count = n;
        who = new address[](count);
        times = new uint256[](count);
        for (uint256 i = 0; i < count; i++) {
            who[i] = list[n - 1 - i];
            times[i] = mintedAt[who[i]];
        }
    }

    function setMintRules(uint256 minEth_, bool walletsOnly_) external onlyOwner {
        minEth = minEth_;
        walletsOnly = walletsOnly_;
        emit MintRulesChanged(minEth_, walletsOnly_);
    }
}

/// @notice GiwaBets Points, 10 for every bet, won or lost.
contract GBP is Coin("GiwaBets Points", "GBP") {
    /// everything a wallet ever earned: spending points later doesn't cost it its rank
    mapping(address => uint256) public earned;

    function _give(address to, uint256 amount) internal override {
        earned[to] += amount;
        super._give(to, amount);
    }
}
