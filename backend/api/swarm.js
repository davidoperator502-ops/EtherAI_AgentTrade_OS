export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed. Use POST.' });
  }

  const { asset, currentPrice, userProfile, campaignId } = req.body;

  try {
    console.log(`[SWARM API] Iniciando distribución viral para ${asset} a $${currentPrice}...`);
    console.log(`[SWARM API] Usuario: ${userProfile}, Campaign: ${campaignId}`);

    await new Promise(resolve => setTimeout(resolve, 2500));

    const platformResults = [];
    const networks = ['TikTok', 'Instagram Reels', 'X (Twitter)'];
    
    for (const network of networks) {
      const baseViews = network === 'TikTok' ? 150 : network === 'Instagram Reels' ? 80 : 200;
      const variance = Math.floor(Math.random() * 100);
      
      platformResults.push({
        network,
        status: 'published',
        url: generateMockUrl(network),
        initial_seed_views: baseViews + variance,
        reach: Math.floor((baseViews + variance) * (Math.random() * 3 + 2)),
        engagement: (Math.random() * 5 + 2).toFixed(2) + '%'
      });
    }

    const referralCode = userProfile 
      ? `${userProfile.toLowerCase().replace(/\s+/g, '_')}_alpha_${Date.now().toString(36)}`
      : `user_alpha_${Date.now().toString(36)}`;

    const swarmResponse = {
      success: true,
      message: `Swarm Auto-Post desplegado con éxito en ${networks.length} plataformas.`,
      timestamp: new Date().toISOString(),
      campaign_id: campaignId || `ETH-VR-${Math.floor(Math.random() * 100000)}`,
      cta_link: `https://etherai.trade/join?ref=${referralCode}`,
      referral_code: referralCode,
      total_reach: platformResults.reduce((sum, p) => sum + p.reach, 0),
      platforms: platformResults,
      analytics: {
        estimated_signups: Math.floor(Math.random() * 15) + 5,
        estimated_conversion_rate: (Math.random() * 3 + 1.5).toFixed(2) + '%',
        projected_mrr: (Math.random() * 200 + 50).toFixed(2)
      }
    };

    console.log(`[SWARM API] Distribución completada. Reach total: ${swarmResponse.total_reach}`);

    return res.status(200).json(swarmResponse);

  } catch (error) {
    console.error('[SWARM API] Error en distribución:', error);
    return res.status(500).json({ 
      error: 'Fallo crítico en el enjambre de distribución.',
      details: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
}

function generateMockUrl(network) {
  const randomNum = Math.floor(Math.random() * 9999999) + 1000000;
  const randomAlpha = Math.random().toString(36).substring(2, 8);
  
  switch (network) {
    case 'TikTok':
      return `https://tiktok.com/@etherai/video/${randomNum}`;
    case 'Instagram Reels':
      return `https://instagram.com/reels/C${randomAlpha}/`;
    case 'X (Twitter)':
      return `https://x.com/etherai/status/${randomNum}`;
    default:
      return `https://etherai.trade/content/${randomNum}`;
  }
}
