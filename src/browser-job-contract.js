// Pure contract shared by future gateway and extension adapters. No execution or authorization.
export const CONTRACT_VERSION = 1;
export const TOOL_IDS = Object.freeze(['screenshots','seo','qa','ui-ux','performance','accessibility','security','responsive','links','health']);
export const VIEWPORTS = Object.freeze([375,768,1440]);
export function validateBrowserJob(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Invalid job');
  const allowed = ['tool','url','maxPages','widths'];
  if (Object.keys(input).some(k => !allowed.includes(k))) throw new Error('Unknown job field');
  if (!TOOL_IDS.includes(input.tool)) throw new Error('Unsupported tool');
  if (typeof input.url !== 'string' || input.url.length > 2048) throw new Error('Invalid URL');
  const url = new URL(input.url);
  const host = url.hostname.toLowerCase().replace(/\.$/,'');
  if (!['https:','http:'].includes(url.protocol) || url.username || url.password || url.port ||
      !host.includes('.') || /^(?:\d+\.){3}\d+$/.test(host) || host.includes(':') ||
      /(?:^|\.)(localhost|local|internal|test|invalid|onion|lan|home|corp)$/.test(host) ||
      url.search || url.hash) throw new Error('Public URL without credentials, query or fragment required');
  // DNS, redirect and network checks must also run at execution time.
  const maxPages = input.maxPages === undefined ? 10 : input.maxPages;
  if (!Number.isInteger(maxPages) || maxPages < 1 || maxPages > 60) throw new Error('Invalid page limit');
  const widths = input.widths === undefined ? [...VIEWPORTS] : input.widths;
  if (!Array.isArray(widths) || widths.length < 1 || widths.length > 3 ||
      new Set(widths).size !== widths.length || widths.some(w => !VIEWPORTS.includes(w))) throw new Error('Invalid widths');
  return Object.freeze({version:CONTRACT_VERSION, execution:'browser-local',tool:input.tool,url:url.href,maxPages,widths:Object.freeze([...widths])});
}
export const EVIDENCE_STATES = Object.freeze(['checked','partial','not_verified','not_run']);
export function summarizeEvidence(sections) {
  if (!Array.isArray(sections) || sections.length > TOOL_IDS.length) throw new Error('Invalid sections');
  const seen = new Set();
  const counts = Object.fromEntries(EVIDENCE_STATES.map(s => [s,0]));
  for (const section of sections) {
    if (!section || !TOOL_IDS.includes(section.tool) || seen.has(section.tool) || !EVIDENCE_STATES.includes(section.state)) throw new Error('Invalid evidence section');
    seen.add(section.tool); counts[section.state]++;
  }
  return {counts,reported:seen.size,unreported:TOOL_IDS.length-seen.size};
}
