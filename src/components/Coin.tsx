import React from "react";

// served from /public so it can't break if someone else's GitHub repo disappears
const URL = "/eth.png";

export default function Coin({ size = 16, style }: { size?: number; style?: React.CSSProperties }) {
  return (
    <img
      className="eth-coin"
      src={URL}
      alt="ETH"
      width={size}
      height={size}
      style={{
        display: "inline-block",
        width: size,
        height: size,
        borderRadius: "50%",
        verticalAlign: "-3px",
        objectFit: "cover",
        flexShrink: 0,
        ...style,
      }}
    />
  );
}
