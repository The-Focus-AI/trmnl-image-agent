{ pkgs, ... }:
{
  # Gaia reads this environment for the worker. Its data directory and
  # credential proxy are supplied by the managed node.
  packages = [
    (pkgs.callPackage ./nix/omnigraph.nix { })
    pkgs.duckdb
    pkgs.tesseract
    pkgs.nodejs_24
    pkgs.pnpm
  ];
}
