const crypto = require('crypto');
const { v4: uuidv4 } = require('uuid');

function calculateSignature(payload, sharedSecret) {
  const payloadString = typeof payload === 'string' ? payload : JSON.stringify(payload);
  return crypto.createHmac('sha256', sharedSecret).update(payloadString).digest('hex');
}

function verifySignature(payload, signature, sharedSecret) {
  const expected = calculateSignature(payload, sharedSecret);
  return crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
}

function buildEnvelope(eventType, tenantId, agentId, payload, sharedSecret) {
  const signature = calculateSignature(payload, sharedSecret);
  return {
    event_type: eventType,
    tenant_id: tenantId,
    agent_id: agentId || null,
    idempotency_key: uuidv4(),
    occurred_at: new Date().toISOString(),
    payload: payload,
    signature: signature
  };
}

module.exports = {
  calculateSignature,
  verifySignature,
  buildEnvelope
};
