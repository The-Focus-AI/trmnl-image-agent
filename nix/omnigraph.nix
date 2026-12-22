{
  lib,
  stdenv,
  fetchurl,
  autoPatchelfHook,
}:

# Omnigraph ships prebuilt release archives. Building it from source needs a
# pinned Rust 1.97 toolchain and a long Lance compile, so the environment pins
# the published binary instead, checked against the release's SHA-256.
let
  version = "0.17.1";
  assets = {
    # Verified end to end (Milestone 0 suite).
    x86_64-linux = {
      name = "omnigraph-linux-x86_64.tar.gz";
      sha256 = "758e0ea99b021242b2ddf949ca937fd25d2387a5f8bd4221f1423c5abad01807";
    };
    # Published release checksums; not yet exercised on these platforms.
    aarch64-linux = {
      name = "omnigraph-linux-arm64.tar.gz";
      sha256 = "428b19999f8bc3bb6b9e80c934a2333de75718eacc484d6cbaf236d04eba1335";
    };
    aarch64-darwin = {
      name = "omnigraph-macos-arm64.tar.gz";
      sha256 = "96f6f56c8520dfb43030a83da447c857823a9b419bc7100b274a1b174f246a5f";
    };
  };
  asset =
    assets.${stdenv.hostPlatform.system}
      or (throw "omnigraph ${version}: no pinned release archive for ${stdenv.hostPlatform.system}");
in
stdenv.mkDerivation {
  pname = "omnigraph";
  inherit version;

  src = fetchurl {
    url = "https://github.com/ModernRelay/omnigraph/releases/download/v${version}/${asset.name}";
    inherit (asset) sha256;
  };
  sourceRoot = ".";

  nativeBuildInputs = lib.optionals stdenv.hostPlatform.isLinux [ autoPatchelfHook ];
  buildInputs = lib.optionals stdenv.hostPlatform.isLinux [ stdenv.cc.cc.lib ];

  installPhase = ''
    runHook preInstall
    install -Dm755 omnigraph omnigraph-server -t $out/bin
    runHook postInstall
  '';

  meta = {
    description = "Omnigraph CLI and server (typed graph database with branching and Cedar policy)";
    homepage = "https://github.com/ModernRelay/omnigraph";
    license = lib.licenses.mit;
    platforms = builtins.attrNames assets;
  };
}
