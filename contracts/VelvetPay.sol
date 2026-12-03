// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

interface IERC20 {
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
}

/// @title VelvetPay
/// @notice Takes USDG for a Velvet order and sends it straight to the treasury.
///         The contract never holds funds. The backend watches for `Paid` and
///         launches the machine for that order.
contract VelvetPay {
    IERC20 public immutable usdg;
    address public owner;
    address public treasury;
    mapping(bytes32 => bool) public paid;

    event Paid(bytes32 indexed orderId, address indexed payer, uint256 amount);
    event TreasuryChanged(address treasury);
    event OwnerChanged(address owner);

    error NotOwner();
    error ZeroAddress();
    error ZeroAmount();
    error AlreadyPaid();
    error TransferFailed();

    constructor(address usdg_, address treasury_) {
        if (usdg_ == address(0) || treasury_ == address(0)) revert ZeroAddress();
        usdg = IERC20(usdg_);
        treasury = treasury_;
        owner = msg.sender;
    }

    function pay(bytes32 orderId, uint256 amount) external {
        if (amount == 0) revert ZeroAmount();
        if (paid[orderId]) revert AlreadyPaid();
        paid[orderId] = true;
        // Low-level call so tokens that return nothing are handled too.
        (bool ok, bytes memory data) =
            address(usdg).call(abi.encodeCall(IERC20.transferFrom, (msg.sender, treasury, amount)));
        if (!ok || (data.length != 0 && !abi.decode(data, (bool)))) revert TransferFailed();
        emit Paid(orderId, msg.sender, amount);
    }

    function setTreasury(address treasury_) external {
        if (msg.sender != owner) revert NotOwner();
        if (treasury_ == address(0)) revert ZeroAddress();
        treasury = treasury_;
        emit TreasuryChanged(treasury_);
    }

    function setOwner(address owner_) external {
        if (msg.sender != owner) revert NotOwner();
        if (owner_ == address(0)) revert ZeroAddress();
        owner = owner_;
        emit OwnerChanged(owner_);
    }
}
