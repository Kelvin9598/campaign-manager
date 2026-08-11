const axios = require('axios');
const { buildEnvelope } = require('../utils/mia');
require('dotenv').config();

const ROLLBOTS_ENDPOINT = `${process.env.ROLLBOTS_HOST}/functions/v1/multi-agent-webhook`;

async function callRollbots(envelope) {
  const response = await axios.post(ROLLBOTS_ENDPOINT, envelope, {
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${process.env.ROLLBOTS_BEARER_TOKEN}`
    }
  });
  return response.data;
}

async function fetchLeadsAndCampaigns(tenantId, sharedSecret) {
  const payload = { action: "fetch_pending_campaign_leads" };
  const envelope = buildEnvelope("query_campaign_leads", tenantId, null, payload, sharedSecret);
  return await callRollbots(envelope);
}

async function fetchCampaignTemplates(tenantId, campaignId, sharedSecret) {
  const payload = { campaign_id: campaignId };
  const envelope = buildEnvelope("get_campaign_templates", tenantId, null, payload, sharedSecret);
  return await callRollbots(envelope);
}

async function triggerMessageSend(tenantId, agentId, campaignId, leadId, source, sequenceDay, template, sharedSecret) {
  const payload = {
    campaign_id: campaignId,
    lead_id: leadId,
    source: source,
    sequence_day: sequenceDay,
    template: template
  };
  const envelope = buildEnvelope("trigger_campaign_message", tenantId, agentId, payload, sharedSecret);
  return await callRollbots(envelope);
}

module.exports = {
  fetchLeadsAndCampaigns,
  fetchCampaignTemplates,
  triggerMessageSend
};
