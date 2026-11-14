import { json } from '../lib/http.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') return json(res, 405, { error: 'method_not_allowed' });
  const emailEnabled = !!(process.env.RESEND_API_KEY && process.env.MAIL_FROM);
  return json(res, 200, { emailEnabled });
}
