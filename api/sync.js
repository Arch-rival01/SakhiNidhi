export default function handler(_req, res) {
  return res.status(410).json({
    error: 'This legacy sync route has been retired.',
    message: 'Configure clients to use the authenticated backend sync service.'
  });
}
