// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/// @title Checks the random numbers of drand inside a contract
/// @notice drand is a public source of random numbers, run together by independent organisations. Its network
///         "quicknet" publishes a new one every 3 seconds, with a signature that only the whole network can make. This
///         library checks that signature with the BLS12-381 precompiles (EIP-2537). So it doesn't matter who hands
///         in a number: a wrong one doesn't get through, and nobody can know a right one before its time.
///         Chain: 52db9ba70e0cc0f6eaf7803dd07447a1f5477735fd3f661792ba94600c84e971, scheme bls-unchained-g1-rfc9380
library Drand {
    uint256 private constant GENESIS = 1692803367; // time of round 1
    uint256 private constant PERIOD = 3;

    /* the field BLS12-381 works in, split into its upper 128 and lower 256 bits */
    uint256 private constant P_HI = 0x1a0111ea397fe69a4b1ba7b6434bacd7;
    uint256 private constant P_LO = 0x64774b84f38512bf6730d2a0f6b0f6241eabfffeb153ffffb9feffffffffaaab;
    /* (p - 1) / 2: of the two square roots, the one above this is "the larger one" */
    uint256 private constant HALF_HI = 0x0d0088f51cbff34d258dd3db21a5d66b;
    uint256 private constant HALF_LO = 0xb23ba5c279c2895fb39869507b587b120f55ffff58a9ffffdcff7fffffffd555;

    bytes private constant P = hex"000000000000000000000000000000001a0111ea397fe69a4b1ba7b6434bacd764774b84f38512bf6730d2a0f6b0f6241eabfffeb153ffffb9feffffffffaaab";
    /* (p + 1) / 4: a number to this power is its square root */
    bytes private constant ROOT = hex"0680447a8e5ff9a692c6e9ed90d2eb35d91dd2e13ce144afd9cc34a83dac3d8907aaffffac54ffffee7fbfffffffeaab";
    /* how hashes are turned into points in this scheme, with the length (43) at the end */
    bytes private constant DOMAIN = "BLS_SIG_BLS12381G1_XMD:SHA-256_SSWU_RO_NUL_\x2b";
    /* the generator of G2, negated */
    bytes private constant MINUS_G2 = hex"00000000000000000000000000000000024aa2b2f08f0a91260805272dc51051c6e47ad4fa403b02b4510b647ae3d1770bac0326a805bbefd48056c8c121bdb80000000000000000000000000000000013e02b6052719f607dacd3a088274f65596bd0d09920b61ab5da61bbdc7f5049334cf11213945d57e5ac7d055d042b7e000000000000000000000000000000000d1b3cc2c7027888be51d9ef691d77bcb679afda66c73f17f9ee3837a55024f78c71363275a75d75d86bab79f74782aa0000000000000000000000000000000013fa4d4a0ad8b1ce186ed5061789213d993923066dddaf1040bc3ff59f825c78df74f2d75467e25e0f55f8a00fa030ed";
    /* the public key of quicknet */
    bytes private constant KEY = hex"000000000000000000000000000000000d1fec758c921cc22b0e17e63aaf4bcb5ed66304de9cf809bd274ca73bab4af5a6e9c76a4bc09e76eae8991ef5ece45a0000000000000000000000000000000003cf0f2896adee7eb8b5f01fcad3912212c437e0073e911fb90022d3e760183c8c4b450b6a0a6c3ac6a5776a2d106451000000000000000000000000000000000e5db2b6bfbb01c867749cadffca88b36c24f3012ba09fc4d3022c5c37dce0f977d3adb5d183c7477c442b1f045152730000000000000000000000000000000001a714f2edb74119a2f2b0d5a7c75ba902d163700a61bc224ededd8e63aef7be1aaf8e93d7a9718b047ccddb3eb5d68b";

    /// @notice The first drand round that is published at `time` or later.
    function roundAt(uint256 time) internal pure returns (uint256) {
        return (time - GENESIS + PERIOD - 1) / PERIOD + 1;
    }

    /// @notice The random number of a round, as drand publishes it. Reverts if the signature isn't drand's.
    /// @param signature 48 bytes, exactly as in https://api.drand.sh/<chain>/public/<round>
    function check(uint256 round, bytes calldata signature) internal view returns (bytes32) {
        bytes memory hashed = _hashToPoint(sha256(abi.encodePacked(uint64(round))));
        bytes memory out = _call(0x0f, abi.encodePacked(_point(signature), MINUS_G2, hashed, KEY), 32); // pairing
        require(abi.decode(out, (uint256)) == 1, "not drand's signature");
        return sha256(signature);
    }

    /// The signature is a point with only its x written out. This works out y.
    function _point(bytes calldata s) private view returns (bytes memory) {
        require(s.length == 48 && uint8(s[0]) & 0xc0 == 0x80, "not a signature");
        bool larger = uint8(s[0]) & 0x20 != 0;
        uint256 xHi = uint128(bytes16(s[:16])) & 0x1fffffffffffffffffffffffffffffff;
        uint256 xLo = uint256(bytes32(s[16:]));
        // y * y = x * x * x + 4
        (uint256 hi, uint256 lo) = _power(xHi, xLo, hex"03");
        unchecked {
            lo += 4;
            if (lo < 4) hi++;
        }
        (hi, lo) = _power(hi, lo, ROOT);
        if ((hi > HALF_HI || (hi == HALF_HI && lo > HALF_LO)) != larger) {
            unchecked {
                hi = P_HI - hi - (lo > P_LO ? 1 : 0);
                lo = P_LO - lo;
            }
        }
        // if x has no point, the pairing notices that this one isn't on the curve
        return abi.encodePacked(xHi, xLo, hi, lo);
    }

    /// RFC 9380, hash_to_curve for G1
    function _hashToPoint(bytes32 message) private view returns (bytes memory) {
        bytes32 b0 = sha256(abi.encodePacked(bytes32(0), bytes32(0), message, uint16(128), uint8(0), DOMAIN));
        bytes32 b1 = sha256(abi.encodePacked(b0, uint8(1), DOMAIN));
        bytes32 b2 = sha256(abi.encodePacked(b0 ^ b1, uint8(2), DOMAIN));
        bytes32 b3 = sha256(abi.encodePacked(b0 ^ b2, uint8(3), DOMAIN));
        bytes32 b4 = sha256(abi.encodePacked(b0 ^ b3, uint8(4), DOMAIN));
        return _call(0x0b, abi.encodePacked(_map(b1, b2), _map(b3, b4)), 128); // add the two points
    }

    function _map(bytes32 a, bytes32 b) private view returns (bytes memory) {
        (uint256 hi, uint256 lo) = _power(uint256(a), uint256(b), hex"01"); // only the remainder by p
        return _call(0x10, abi.encodePacked(hi, lo), 128);
    }

    /// (hi, lo) to the power of `e`, modulo p
    function _power(uint256 hi, uint256 lo, bytes memory e) private view returns (uint256, uint256) {
        return abi.decode(_call(0x05, abi.encodePacked(uint256(64), e.length, uint256(64), hi, lo, e, P), 64), (uint256, uint256));
    }

    function _call(uint160 precompile, bytes memory input, uint256 size) private view returns (bytes memory out) {
        bool ok;
        (ok, out) = address(precompile).staticcall(input);
        require(ok && out.length == size, "not drand's signature");
    }
}
