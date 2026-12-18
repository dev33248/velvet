// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

// Stand-ins for the tests only. Never deployed.
contract MockUSDG {
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    function mint(address to, uint256 a) external {
        balanceOf[to] += a;
    }

    function approve(address s, uint256 a) external returns (bool) {
        allowance[msg.sender][s] = a;
        return true;
    }

    function transfer(address to, uint256 a) external returns (bool) {
        balanceOf[msg.sender] -= a;
        balanceOf[to] += a;
        return true;
    }

    function transferFrom(address f, address to, uint256 a) external returns (bool) {
        allowance[f][msg.sender] -= a;
        balanceOf[f] -= a;
        balanceOf[to] += a;
        return true;
    }
}

/// A plain ERC-4626 style vault whose value can be pushed up (interest), down (a loss),
/// and whose cash can be locked away (fully lent out).
contract MockVault {
    MockUSDG public immutable token;
    uint256 public totalShares;
    uint256 public lent; // USDG owed to the vault but not in it right now
    mapping(address => uint256) public balanceOf;

    constructor(MockUSDG t) {
        token = t;
    }

    function asset() external view returns (address) {
        return address(token);
    }

    function totalAssets() public view returns (uint256) {
        return token.balanceOf(address(this)) + lent;
    }

    function convertToAssets(uint256 s) public view returns (uint256) {
        return totalShares == 0 ? s : (s * totalAssets()) / totalShares;
    }

    function convertToShares(uint256 a) public view returns (uint256) {
        return totalShares == 0 ? a : (a * totalShares) / totalAssets();
    }

    function previewWithdraw(uint256 a) public view returns (uint256) {
        if (totalShares == 0) return a;
        uint256 t = totalAssets();
        return (a * totalShares + t - 1) / t; // rounds up, as the standard says
    }

    function maxRedeem(address who) external view returns (uint256) {
        uint256 cash = convertToShares(token.balanceOf(address(this)));
        return balanceOf[who] < cash ? balanceOf[who] : cash;
    }

    function deposit(uint256 a, address to) external returns (uint256 s) {
        s = convertToShares(a);
        token.transferFrom(msg.sender, address(this), a);
        totalShares += s;
        balanceOf[to] += s;
    }

    function redeem(uint256 s, address to, address from) external returns (uint256 a) {
        require(from == msg.sender, "owner");
        a = convertToAssets(s);
        balanceOf[from] -= s;
        totalShares -= s;
        token.transfer(to, a); // reverts when the cash isn't there
    }

    // test levers
    function lend(uint256 a) external {
        token.transfer(address(0xdead), a);
        lent += a;
    }

    function lose(uint256 a) external {
        lent -= a;
    }
}
