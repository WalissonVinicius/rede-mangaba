import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  devIndicators: false,
  // Prévia pelo Tailscale (tailscale serve): libera o HMR e os assets de dev para *.ts.net (** = qualquer nível de subdomínio).
  allowedDevOrigins: ["**.ts.net"],
};

export default nextConfig;
