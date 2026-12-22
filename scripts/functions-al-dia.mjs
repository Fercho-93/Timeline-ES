// ¿Están publicadas las Cloud Functions de este código? La app y el servidor de avisos se publican por separado, y una
// versión de la App Store con el servidor antiguo parece que funciona pero no avisa. Lo comprueba beta-firmada.yml antes de
// compilar: el último cambio de functions/ tiene que estar en la última publicación correcta de «Publicar Cloud Functions».
// Uso: GH_TOKEN=… GITHUB_REPOSITORY=dueño/repo node scripts/functions-al-dia.mjs
const repo = process.env.GITHUB_REPOSITORY, token = process.env.GH_TOKEN;
const api = async path => {
  const response = await fetch(`https://api.github.com/repos/${repo}/${path}`, { headers: { Accept: 'application/vnd.github+json', ...(token ? { Authorization: `Bearer ${token}` } : {}) } });
  if (!response.ok) throw Error(`GitHub respondió ${response.status} a ${path}`);
  return response.json();
};
const [change] = await api(`commits?path=functions&sha=${process.env.GITHUB_SHA || 'main'}&per_page=1`);
const { workflow_runs: [published] } = await api('actions/workflows/functions.yml/runs?branch=main&status=success&per_page=1');
if (!published) throw Error('Las Cloud Functions no se han publicado nunca.');
const { status } = await api(`compare/${change.sha}...${published.head_sha}`);
if (!['ahead', 'identical'].includes(status)) {
  console.error(`Faltan por publicar cambios de functions/ (${change.sha.slice(0, 7)}). Lanza «Publicar Cloud Functions» en Actions y repite.`);
  process.exit(1);
}
console.log(`Cloud Functions al día: el último cambio (${change.sha.slice(0, 7)}) está en lo publicado el ${published.created_at}.`);
