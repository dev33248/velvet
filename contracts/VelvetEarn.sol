// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

interface IERC20 {
    function transfer(address to, uint256 amount) external returns (bool);
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
    function approve(address spender, uint256 amount) external returns (bool);
    function balanceOf(address who) external view returns (uint256);
}

/// The part of ERC-4626 that VelvetEarn uses. Morpho vaults and Spark Savings both follow it.
interface IVault {
    function asset() external view returns (address);
    function deposit(uint256 assets, address receiver) external returns (uint256 shares);
    function redeem(uint256 shares, address receiver, address owner) external returns (uint256 assets);
    function convertToAssets(uint256 shares) external view returns (uint256 assets);
    function convertToShares(uint256 assets) external view returns (uint256 shares);
    function previewWithdraw(uint256 assets) external view returns (uint256 shares);
}

/// @title VelvetEarn
/// @notice Deposit USDG into a lending vault through Velvet, and take it out again.
///
///         Each tier is one outside vault. Your USDG goes into that vault and this
///         contract holds the vault's shares in your name: it records exactly how
///         many shares are yours, so nobody's deposit is pooled with anyone else's
///         at a price this contract sets.
///
///         What the owner can do: add a tier, cap it, and close it to new deposits.
///         What the owner can never do: move, freeze or reassign anyone's shares.
///         Withdrawals cannot be paused. There is no upgrade path.
///
///         Risk lives in the vaults. If a vault loses money, the shares are worth
///         less and you get back less. If a vault is fully lent out, a withdrawal
///         waits until it has USDG again.
contract VelvetEarn {
    struct Tier {
        IVault vault;
        uint256 cap; // the most USDG of deposits this tier takes in total
        uint256 principal; // USDG deposited and not yet withdrawn, all users
        bool open; // taking new deposits
    }
    struct Position {
        uint256 shares; // vault shares held for this user
        uint256 principal; // USDG the user put in that is still here
    }

    IERC20 public immutable usdg;
    address public owner;
    address public pendingOwner;
    Tier[] public tiers;
    mapping(uint256 => mapping(address => Position)) public positions;
    /// A user may let one other contract collect their interest (never their deposit).
    /// This is what will let vRAM turn interest into GPU time later.
    mapping(address => mapping(address => bool)) public collector;
    uint256 private locked = 1;

    event TierAdded(uint256 indexed tier, address vault, uint256 cap);
    event TierChanged(uint256 indexed tier, uint256 cap, bool open);
    event Deposited(uint256 indexed tier, address indexed user, uint256 assets, uint256 shares);
    event Withdrawn(uint256 indexed tier, address indexed user, address to, uint256 assets, uint256 shares, uint256 principal);
    event InterestTaken(uint256 indexed tier, address indexed user, address to, uint256 assets, uint256 shares);
    event CollectorSet(address indexed user, address indexed who, bool allowed);
    event OwnerProposed(address owner);
    event OwnerChanged(address owner);

    error NotOwner();
    error ZeroAddress();
    error ZeroAmount();
    error WrongAsset();
    error NoTier();
    error Closed();
    error OverCap();
    error TooMuch();
    error NotAllowed();
    error Reentered();
    error TransferFailed();

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }
    modifier lock() {
        if (locked != 1) revert Reentered();
        locked = 2;
        _;
        locked = 1;
    }

    constructor(address usdg_, address owner_) {
        if (usdg_ == address(0) || owner_ == address(0)) revert ZeroAddress();
        usdg = IERC20(usdg_);
        owner = owner_;
    }

    // ---------- owner: tiers only ----------

    function addTier(address vault, uint256 cap) external onlyOwner returns (uint256 id) {
        if (vault == address(0)) revert ZeroAddress();
        if (IVault(vault).asset() != address(usdg)) revert WrongAsset();
        tiers.push(Tier(IVault(vault), cap, 0, true));
        id = tiers.length - 1;
        emit TierAdded(id, vault, cap);
    }

    /// Change a tier's cap or close it to new deposits. Money already in can always leave.
    function setTier(uint256 tier, uint256 cap, bool open) external onlyOwner {
        Tier storage t = _tier(tier);
        t.cap = cap;
        t.open = open;
        emit TierChanged(tier, cap, open);
    }

    function proposeOwner(address next) external onlyOwner {
        pendingOwner = next;
        emit OwnerProposed(next);
    }

    function acceptOwner() external {
        if (msg.sender != pendingOwner) revert NotOwner();
        owner = pendingOwner;
        pendingOwner = address(0);
        emit OwnerChanged(owner);
    }

    // ---------- users ----------

    function deposit(uint256 tier, uint256 assets) external lock returns (uint256 shares) {
        Tier storage t = _tier(tier);
        if (assets == 0) revert ZeroAmount();
        if (!t.open) revert Closed();
        if (t.principal + assets > t.cap) revert OverCap();
        _pull(msg.sender, assets);
        _approve(address(t.vault), assets);
        shares = t.vault.deposit(assets, address(this));
        if (shares == 0) revert ZeroAmount();
        _approve(address(t.vault), 0);
        Position storage p = positions[tier][msg.sender];
        p.shares += shares;
        p.principal += assets;
        t.principal += assets;
        emit Deposited(tier, msg.sender, assets, shares);
    }

    /// Take out `assets` USDG of what your position is worth, deposit and interest alike.
    function withdraw(uint256 tier, uint256 assets, address to) external lock returns (uint256 shares) {
        Tier storage t = _tier(tier);
        Position storage p = positions[tier][msg.sender];
        if (assets == 0) revert ZeroAmount();
        shares = t.vault.previewWithdraw(assets);
        if (shares > p.shares) revert TooMuch();
        _out(tier, t, p, msg.sender, shares, to);
    }

    /// Take out everything in one go, down to the last share.
    function withdrawAll(uint256 tier, address to) external lock returns (uint256 assets) {
        Tier storage t = _tier(tier);
        Position storage p = positions[tier][msg.sender];
        if (p.shares == 0) revert ZeroAmount();
        assets = _out(tier, t, p, msg.sender, p.shares, to);
    }

    /// Take only the interest and leave the deposit where it is.
    function takeInterest(uint256 tier, address to) external lock returns (uint256 assets) {
        assets = _interest(tier, msg.sender, to);
    }

    /// Let another contract collect your interest for you, or stop it.
    function setCollector(address who, bool allowed) external {
        collector[msg.sender][who] = allowed;
        emit CollectorSet(msg.sender, who, allowed);
    }

    /// A collector the user approved takes that user's interest. It can never touch the deposit.
    function collectInterest(uint256 tier, address user, address to) external lock returns (uint256 assets) {
        if (!collector[user][msg.sender]) revert NotAllowed();
        assets = _interest(tier, user, to);
    }

    // ---------- views ----------

    function tierCount() external view returns (uint256) {
        return tiers.length;
    }

    /// What a position is worth in USDG right now.
    function valueOf(uint256 tier, address user) public view returns (uint256) {
        return _tier(tier).vault.convertToAssets(positions[tier][user].shares);
    }

    /// Interest earned and not yet taken. Zero if the vault is down on the deposit.
    function interestOf(uint256 tier, address user) public view returns (uint256) {
        uint256 v = valueOf(tier, user);
        uint256 d = positions[tier][user].principal;
        return v > d ? v - d : 0;
    }

    /// How much of a position the vault can surely pay out this moment: the USDG sitting
    /// in the vault unlent. The vault may be able to free more than this when asked.
    /// (Morpho's V2 vaults answer 0 to the standard "max" questions, so this asks the token.)
    function withdrawableNow(uint256 tier, address user) external view returns (uint256) {
        uint256 v = valueOf(tier, user);
        uint256 idle = usdg.balanceOf(address(_tier(tier).vault));
        return v < idle ? v : idle;
    }

    // ---------- inside ----------

    function _tier(uint256 tier) private view returns (Tier storage) {
        if (tier >= tiers.length) revert NoTier();
        return tiers[tier];
    }

    function _out(uint256 tier, Tier storage t, Position storage p, address user, uint256 shares, address to) private returns (uint256 assets) {
        if (to == address(0)) revert ZeroAddress();
        // The deposit shrinks in step with the shares leaving, so interest stays in proportion.
        uint256 d = shares == p.shares ? p.principal : (p.principal * shares) / p.shares;
        p.shares -= shares;
        p.principal -= d;
        t.principal -= d;
        assets = t.vault.redeem(shares, to, address(this));
        emit Withdrawn(tier, user, to, assets, shares, d);
    }

    function _interest(uint256 tier, address user, address to) private returns (uint256 assets) {
        if (to == address(0)) revert ZeroAddress();
        Tier storage t = _tier(tier);
        Position storage p = positions[tier][user];
        uint256 due = interestOf(tier, user);
        if (due == 0) revert ZeroAmount();
        // Rounded down, so what leaves is never more than the interest and the deposit stays whole.
        uint256 shares = t.vault.convertToShares(due);
        if (shares == 0) revert ZeroAmount();
        if (shares >= p.shares) revert TooMuch();
        p.shares -= shares;
        assets = t.vault.redeem(shares, to, address(this));
        emit InterestTaken(tier, user, to, assets, shares);
    }

    function _pull(address from, uint256 amount) private {
        (bool ok, bytes memory r) = address(usdg).call(abi.encodeCall(IERC20.transferFrom, (from, address(this), amount)));
        if (!ok || (r.length != 0 && !abi.decode(r, (bool)))) revert TransferFailed();
    }

    function _approve(address spender, uint256 amount) private {
        (bool ok, bytes memory r) = address(usdg).call(abi.encodeCall(IERC20.approve, (spender, amount)));
        if (!ok || (r.length != 0 && !abi.decode(r, (bool)))) revert TransferFailed();
    }
}
