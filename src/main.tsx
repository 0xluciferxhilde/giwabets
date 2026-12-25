import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "@rainbow-me/rainbowkit/styles.css";
import "./ui.css";
import { WagmiProvider } from "wagmi";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RainbowKitProvider, darkTheme, lightTheme } from "@rainbow-me/rainbowkit";
import { giwaSepolia, wagmiConfig } from "./lib/wagmi";
import { useTheme } from "./lib/theme";

const qc = new QueryClient();
const font = "\"Archivo GB\", system-ui, sans-serif";
const dark = { ...darkTheme({ accentColor: "#a3dcc3", accentColorForeground: "#0e1513", borderRadius: "medium" }) };
dark.fonts = { body: font };
dark.colors = { ...dark.colors, modalBackground: "#191e21", modalBorder: "#2a3236", closeButtonBackground: "#252d31", actionButtonSecondaryBackground: "#252d31", menuItemBackground: "#252d31", profileForeground: "#252d31" };
const light = { ...lightTheme({ accentColor: "#1a7c60", borderRadius: "medium" }) };
light.fonts = { body: font };

function Root() {
  const { theme } = useTheme();
  return (
    <RainbowKitProvider theme={theme === "dark" ? dark : light} modalSize="compact" initialChain={giwaSepolia}>
      <App />
    </RainbowKitProvider>
  );
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <WagmiProvider config={wagmiConfig}>
      <QueryClientProvider client={qc}>
        <Root />
      </QueryClientProvider>
    </WagmiProvider>
  </React.StrictMode>,
);
