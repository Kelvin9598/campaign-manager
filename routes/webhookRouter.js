const express = require('express');
const router = express.Router();
const db = require('../db');
const { verifySignature } = require('../utils/mia');
const { fetchCampaignTemplates } = require('../services/rollbotsApi');

router.post('/', async (req, res) => {
  const { event_type, tenant_id, agent_id, idempotency_key, occurred_at, payload, signature } = req.body;

  if (!event_type || !tenant_id || !idempotency_key || !payload || !signature) {
    return res.status(400).json({ error: "Missing required MIA envelope fields" });
  }

  try {
    // 1. 幂等性去重校验
    const idempCheck = await db.query('SELECT idempotency_key FROM idempotency_logs WHERE idempotency_key = $1', [idempotency_key]);
    if (idempCheck.rows.length > 0) {
      return res.status(200).json({ status: "DUPLICATE_EVENT" });
    }

    // 2. 租户密钥及签名校验
    let sharedSecret = "default_onboarding_secret"; // 首次 connect 可使用约定秘钥
    if (event_type !== 'connect_integration') {
      const tenantRes = await db.query('SELECT shared_secret FROM tenants WHERE tenant_id = $1', [tenant_id]);
      if (tenantRes.rows.length === 0) {
        return res.status(403).json({ error: "Tenant not found" });
      }
      sharedSecret = tenantRes.rows[0].shared_secret;
    }

    if (!verifySignature(payload, signature, sharedSecret)) {
      return res.status(401).json({ error: "Invalid signature" });
    }

    // 记录幂等 key
    await db.query('INSERT INTO idempotency_logs (idempotency_key) VALUES ($1)', [idempotency_key]);

    // 3. 事件路由分发
    switch (event_type) {
      case 'connect_integration': {
        const { client_shared_secret } = payload;
        await db.query(
          'INSERT INTO tenants (tenant_id, shared_secret) VALUES ($1, $2) ON CONFLICT (tenant_id) DO UPDATE SET shared_secret = $2',
          [tenant_id, client_shared_secret || sharedSecret]
        );
        return res.status(200).json({ status: "SUCCESS", message: "Integration connected" });
      }

      case 'campaign_lead_responded': {
        const { campaign_id, lead_id } = payload;
        // 仅标记此特定 lead 的 campaign 为完成，不影响其他 lead
        await db.query(
          `UPDATE campaign_leads SET status = 'completed' WHERE campaign_id = $1 AND lead_id = $2`,
          [campaign_id, lead_id]
        );
        return res.status(200).json({ status: "SUCCESS", message: "Lead marked as completed" });
      }

      case 'lead_report_submitted': {
        const { campaign_id, lead_id, report } = payload;
        await db.query(
          `INSERT INTO lead_reports (tenant_id, campaign_id, lead_id, report_data) VALUES ($1, $2, $3, $4)`,
          [tenant_id, campaign_id, lead_id, JSON.stringify(report)]
        );
        return res.status(200).json({ status: "SUCCESS", message: "Report saved" });
      }

      case 'lead_deleted': {
        const { lead_id } = payload;
        // 遵从 PDPA/GDPR：仅清理与该 lead_id 相关的行，保留整体 Campaign 结构与其它 Lead
        await db.query(`DELETE FROM campaign_leads WHERE lead_id = $1`, [lead_id]);
        await db.query(`DELETE FROM lead_reports WHERE lead_id = $1`, [lead_id]);
        return res.status(200).json({ status: "SUCCESS", message: "Lead specific data purged" });
      }

      default:
        return res.status(400).json({ error: "Unsupported event_type" });
    }
  } catch (err) {
    console.error("Webhook Error:", err);
    return res.status(500).json({ error: "Internal Server Error" });
  }
});

module.exports = router;
