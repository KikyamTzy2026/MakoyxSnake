import { handleApi } from '../lib/api-handler.js';

export default async function handler(req, res) {
  // Vercel may already parse body
  if (req.body && typeof req.body === 'object') {
    // ok
  } else if (typeof req.body === 'string') {
    try { req.body = JSON.parse(req.body); } catch { req.body = {}; }
  } else {
    // read raw if needed
    req.body = req.body || {};
  }
  return handleApi(req, res);
}

export const config = {
  api: { bodyParser: true },
};
