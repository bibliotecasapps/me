import { dispatch } from '../handlers/router.js';

// Payment providers sign the original bytes of the request body.
export const config = { api: { bodyParser: false } };
export default dispatch;
