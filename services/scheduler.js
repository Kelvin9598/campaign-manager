const cron = require('node-cron');
const db = require('../db');
const { fetchLeadsAndCampaigns, fetchCampaignTemplates, triggerMessageSend } = require('./rollbotsApi');

// 轮询提取新 Campaign 和 Leads 任务
async function pollNewLeadsAndCampaigns() {
  try {
    const tenants = await db.query('SELECT tenant_id, shared_secret FROM tenants');
    for (const tenant of tenants.rows) {
      const response = await fetchLeadsAndCampaigns(tenant.tenant_id, tenant.shared_secret);
      
      if (response && response.payload && response.payload.campaigns) {
        for (const item of response.payload.campaigns) {
          const { campaign_id, source, lead_id } = item;

          // 1. 确保 Campaign 及其 0/3/7 模版已同步
          const campCheck = await db.query('SELECT campaign_id FROM campaigns WHERE campaign_id = $1', [campaign_id]);
          if (campCheck.rows.length === 0) {
            const tmplResponse = await fetchCampaignTemplates(tenant.tenant_id, campaign_id, tenant.shared_secret);
            const { day_0_template, day_3_template, day_7_template } = tmplResponse.payload;

            await db.query(
              `INSERT INTO campaigns (campaign_id, tenant_id, source, day_0_template, day_3_template, day_7_template)
               VALUES ($1, $2, $3, $4, $5, $6)`,
              [campaign_id, tenant.tenant_id, source, day_0_template, day_3_template, day_7_template]
            );
          }

          // 2. 插入 Lead 到 Campaign 计划中
          await db.query(
            `INSERT INTO campaign_leads (campaign_id, lead_id, status, start_date)
             VALUES ($1, $2, 'active', CURRENT_TIMESTAMP)
             ON CONFLICT (campaign_id, lead_id) DO NOTHING`,
            [campaign_id, lead_id]
          );
        }
      }
    }
  } catch (err) {
    console.error("Error polling leads:", err.message);
  }
}

// 调度处理 0天, 3天, 7天 的追发提醒
async function processCampaignSchedules() {
  try {
    const query = `
      SELECT cl.id, cl.campaign_id, cl.lead_id, cl.start_date, cl.last_sent_sequence_day,
             c.tenant_id, c.source, c.day_0_template, c.day_3_template, c.day_7_template,
             t.shared_secret
      FROM campaign_leads cl
      JOIN campaigns c ON cl.campaign_id = c.campaign_id
      JOIN tenants t ON c.tenant_id = t.tenant_id
      WHERE cl.status = 'active'
    `;
    const res = await db.query(query);
    const now = new Date();

    for (const row of res.rows) {
      const startDate = new Date(row.start_date);
      const diffInDays = Math.floor((now - startDate) / (1000 * 60 * 60 * 24));

      let targetSeq = -1;
      let templateToSend = null;

      if (diffInDays >= 7 && row.last_sent_sequence_day < 7) {
        targetSeq = 7;
        templateToSend = row.day_7_template;
      } else if (diffInDays >= 3 && row.last_sent_sequence_day < 3) {
        targetSeq = 3;
        templateToSend = row.day_3_template;
      } else if (diffInDays >= 0 && row.last_sent_sequence_day < 0) {
        targetSeq = 0;
        templateToSend = row.day_0_template;
      }

      if (targetSeq !== -1 && templateToSend) {
        await triggerMessageSend(
          row.tenant_id,
          null,
          row.campaign_id,
          row.lead_id,
          row.source,
          targetSeq,
          templateToSend,
          row.shared_secret
        );

        await db.query(
          `UPDATE campaign_leads SET last_sent_sequence_day = $1 WHERE id = $2`,
          [targetSeq, row.id]
        );

        // 如果第 7 天已发完，自动结束该 Lead 的序列
        if (targetSeq === 7) {
          await db.query(`UPDATE campaign_leads SET status = 'completed' WHERE id = $1`, [row.id]);
        }
      }
    }
  } catch (err) {
    console.error("Error processing schedules:", err.message);
  }
}

function initScheduler() {
  // 每 15 分钟拉取一次新 Leads
  cron.schedule('*/15 * * * *', pollNewLeadsAndCampaigns);

  // 每小时检查并触发一次追发计划
  cron.schedule('0 * * * *', processCampaignSchedules);
}

module.exports = { initScheduler };
