import 'dotenv/config';

// Only report capabilities. Never dump dotenv, the environment or proxy URLs.
const has = (...names) => names.some((name) => Boolean(process.env[name]?.trim()));
const configured = {
  hubUrl: has('HABITAT_HUB_URL', 'GAIA_HUB_URL'),
  hubIdentity: has('HABITAT_HUB_KEY', 'GAIA_HUB_KEY', 'GAIA_AGENT_TOKEN'),
  laptopProxy: has('HTTPS_PROXY', 'HTTP_PROXY'),
  proxyCa: has('NODE_EXTRA_CA_CERTS', 'SSL_CERT_FILE'),
  directParallel: has('PARALLEL_API_KEY'),
  eBirdApi: has('EBIRD_API_KEY'),
};
console.log(configured);
if (process.argv.includes('--check') && !configured.laptopProxy &&
    !(configured.hubUrl && configured.hubIdentity) && !configured.directParallel) {
  console.error('Local Parallel access needs a Gaia agent, a laptop proxy or a direct API key.');
  process.exitCode = 1;
}
