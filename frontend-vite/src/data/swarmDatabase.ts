export interface ViralScript {
  hook: string;
  body: string;
  call_to_action: string;
}

export interface SwarmVideo {
  id: string;
  asset_pair: string;
  trade_bias: 'LONG' | 'SHORT' | 'EDUCATIONAL';
  viral_script: ViralScript;
  visual_prompt: string;
  motion_dynamics: string;
}

export const SWARM_INITIAL_DATABASE: SwarmVideo[] = [
  {
    id: "vid_01",
    asset_pair: "BTC/USD",
    trade_bias: "LONG",
    viral_script: {
      hook: "Los holders de Bitcoin acaban de activar el stop loss hunting más predecible del ciclo. El liquidity sweep terminó hace 47 minutos.",
      body: "Observen el H8: el precio penetró la zona de equilibrio, triggered los stops bajo los 58.2K y rebotó en el order block institucional. Los big players absorbieron 2.3B en 4 minutos. El desequilibrio está servido.",
      call_to_action: "Copia este setup de congestión en NexusTrade. Link en bio. El institucional ya se movió."
    },
    visual_prompt: "Cinematic overhead shot of Bitcoin candlestick chart on holographic display, cyberpunk trading terminal with neon green and red data streams, Unreal Engine 5 render, institutional dark room aesthetic, volumetric lighting on screen, Bloomberg terminal reimagined 2045, 8k, cinematic depth of field",
    motion_dynamics: "Slow-motion zoom into candlestick pattern, glitch effect on price spike, smooth camera orbit around trading desk, liquid transition on price reversal"
  },
  {
    id: "vid_02",
    asset_pair: "ETH/USD",
    trade_bias: "SHORT",
    viral_script: {
      hook: "ETH está siendo bombeado artificialmente por liquidity hunters. Esto es lo que realmente está pasando bajo la superficie.",
      body: "El FVG diario del 14 de marzo fue inducido. Observen el volumen: 0.8B de slippage en 12 segundos. El market maker necesita tu stop. La estructura está agotada en H4. El induce-and-reject ya está formado.",
      call_to_action: "El rechazo viene. Copia el short setup en NexusTrade antes del flush. Link en bio."
    },
    visual_prompt: "Ethereum symbol morphing into digital spider web, red laser grid overlay on trading chart, institutional order flow visualization with cascading data, cyberpunk Tokyo trading floor, holographic blockchain network, Unreal Engine 5, 8k cinematic",
    motion_dynamics: "Camera shake on liquidity sweep moment, slow-motion cascade of sell orders, glitch transition between timeframes, fluid particle system representing volume"
  },
  {
    id: "vid_03",
    asset_pair: "SOL/USD",
    trade_bias: "LONG",
    viral_script: {
      hook: "El 94% de traders de Solana están short en este momento exacto. Los dark pools están acumulando silenciosamente.",
      body: "Order block de acumulación en 98.4. El sweep de mínimos eliminó la debilidad. FVG en M15 valida el entry. Los exchanges reportan outflows de 45M SOL en 72 horas. El institucional está stacking.",
      call_to_action: "El squeeze viene. Añade SOL a tu watchlist en NexusTrade. Link en bio. Esto no es consejo, es educación."
    },
    visual_prompt: "Solana blockchain visualized as neon highway system, solana logo transforming into upward arrow made of light trails, trading terminal with dual screen setup, cyberpunk night city skyline, holographic SOL symbol, Unreal Engine 5, 8k photorealistic",
    motion_dynamics: "Accelerating zoom into accumulation zone, particle explosion on price target, slow-motion dark pool visualization, camera pull-back revealing institutional trading floor"
  },
  {
    id: "vid_04",
    asset_pair: "BTC/USD",
    trade_bias: "SHORT",
    viral_script: {
      hook: "Bitcoin acaba de hacer un liquidity sweep clásico. Pero esta vez, el rejection tiene un pattern name específico que necesitas memorizar.",
      body: "Se llama 'Inverse Head and Shoulders of Liquidity'. El precio buscó la liquidity pool sobre los 64.2K, conmem. El fair value gap en 62.8K define tu target. La estructura es simple: donde hay stop hunting, hay oportunidad.",
      call_to_action: "Memoriza este pattern. Copia el setup en NexusTrade. Link en bio."
    },
    visual_prompt: "Bitcoin chart morphing into anatomical heart with circuit board veins, red and green pulse visualization, trading pattern overlaid on human heart rhythm, futuristic medical lab aesthetic, holographic candlesticks, Unreal Engine 5, 8k cinematic",
    motion_dynamics: "Heartbeat sync on price movements, dramatic zoom on pattern formation, smooth morphing between chart and visual metaphor, slow-motion rejection animation"
  },
  {
    id: "vid_05",
    asset_pair: "ETH/USD",
    trade_bias: "LONG",
    viral_script: {
      hook: "Mientras el retail ve crash, el smart money está ejecutando exactamente el mismo trade que hizo en 2020.",
      body: "El order block semanal en 2.847 fue validado. El sweep de liquidity debajo confirmó la debilidad del seller. Trade long con stop en 2.801. Target: 3.200. Risk-reward 1:4. Los indicadores on-chain muestran acumulación exchange.",
      call_to_action: "La historia no se repite, pero sí rima. Copia el playbook en NexusTrade. Link en bio."
    },
    visual_prompt: "Time-lapse of Ethereum price chart transforming into DNA helix, holographic market structure diagrams floating in space, institutional trading algorithm visualization, cybernetic organism aesthetic, neon blue and gold color palette, Unreal Engine 5, 8k photorealistic",
    motion_dynamics: "DNA helix rotation synced with price movement, time-lapse compression showing accumulation pattern, smooth transition between timeframes, floating particle system for volume"
  },
  {
    id: "vid_06",
    asset_pair: "EUR/USD",
    trade_bias: "SHORT",
    viral_script: {
      hook: "El Banco Central Europeo acaba de manipular el EUR/USD. Y los institucionales ya posicionaron el short.",
      body: "El price action en H1 muestra un displacement descendente. El order block bearish entre 1.0890-1.0910 fue penetrated. El FVG en 1.0865 es tu zona de entry. El spread del broker widening indica institutional selling.",
      call_to_action: "El spread no miente. Copia el short en NexusTrade. Link en bio."
    },
    visual_prompt: "Euro symbol as fractured glass structure, EUR/USD chart as destroyed European landmark, central bank building transforming into trading terminal, red arrow breaking through blue barrier, dystopian financial district, holographic forex pairs, Unreal Engine 5, 8k cinematic",
    motion_dynamics: "Glass shatter effect on displacement, slow-motion forex flow visualization, camera orbit around broken structure, particle debris representing volatility"
  },
  {
    id: "vid_07",
    asset_pair: "GBP/JPY",
    trade_bias: "LONG",
    viral_script: {
      hook: "GBP/JPY está en la trampa de liquidez más grande del mes. El market maker necesita tu stop en 188.50.",
      body: "El sweep debajo de 188.20 eliminó los shorts. El subsequent push up validó el order block bull. El 78.6% Fibonacci de todo el movimiento correctivo converge en 191.80. Este es el nivel que el institucional defiende.",
      call_to_action: "El juego es el mismo hace 30 años. Copia el long setup en NexusTrade. Link en bio."
    },
    visual_prompt: "GBP and JPY currency symbols as battling robots in Tokyo neon streets, 188.50 price level as laser barrier being crossed, trading chart as battlefield map, cyberpunk Sumo ring aesthetic, holographic Fibonacci spiral, Unreal Engine 5, 8k photorealistic",
    motion_dynamics: "Robot clash effect on liquidity sweep, slow-motion barrier breakthrough, dynamic camera following price action, particle trail on price movement"
  },
  {
    id: "vid_08",
    asset_pair: "EUR/USD",
    trade_bias: "LONG",
    viral_script: {
      hook: "El 73% de traders retail está short en EUR/USD. Los market makers están huntando tu position mientras duermes.",
      body: "La estructura en D1 muestra lower highs, pero el order block en 1.0840 holding. El liquidity sweep en 1.0780 fue el trigger. El FVG alcista aún no ha sido fill. La divergence RSI/price confirma el reject.",
      call_to_action: "Tu broker gana cuando pierdes. El institucional gana cuando tu broker pierde. NexusTrade link en bio."
    },
    visual_prompt: "EUR/USD chart as mirrored reflection breaking apart, retail trader silhouette vs institutional shark silhouette, holographic price ladder, ocean waves representing market sentiment, cyberpunk Amsterdam canal system, Unreal Engine 5, 8k cinematic",
    motion_dynamics: "Mirror reflection shatter effect, underwater camera movement representing price depth, slow-motion shark approach, bubble visualization for liquidity"
  },
  {
    id: "vid_09",
    asset_pair: "GBP/USD",
    trade_bias: "SHORT",
    viral_script: {
      hook: "Cable está formando una trampa de oso clásica. El BoE no va a salvar tu long position esta vez.",
      body: "El order block bearish en 1.2750-1.2770 fue displacado con momentum. El FVG de continuacion en 1.2700 ofrece short entry. El minimum threshold del BoE policy está quebrado. La estructura cambió a bearish en H4.",
      call_to_action: "La política no predice el precio. El SMC sí. Copia el short en NexusTrade. Link en bio."
    },
    visual_prompt: "GBP/USD chart transforming into Westminster bridge breaking apart, Big Ben clock hands as candlesticks, British flag dissolving into red downward arrow, holographic Bank of England interior, cyberpunk London financial district, Unreal Engine 5, 8k photorealistic",
    motion_dynamics: "Clock mechanism breakdown synced with price action, slow-motion bridge collapse effect, camera fly-through of broken structure, particle dust representing market fear"
  },
  {
    id: "vid_10",
    asset_pair: "USD/JPY",
    trade_bias: "LONG",
    viral_script: {
      hook: "El BoJ va a intervenir. Y cuando lo hagan, el USD/JPY va a hacer exactamente lo opuesto a lo que piensas.",
      body: "La intervención del BoJ es liquidity para el institucional. El sweep del mínimo en 149.80 fue la señal. El order block en 151.20-30 es zona de acumulación. El carry trade unwind está tejido en el price action.",
      call_to_action: "No operes la noticia. Opera la estructura. Copia el setup en NexusTrade. Link en bio."
    },
    visual_prompt: "USD/JPY chart as Japanese torii gate floating in digital void, yen coins melting into dollar bills, BoJ intervention visualized as lightning strike, cyberpunk Tokyo bay with holographic overlays, floating lanterns representing liquidity pools, Unreal Engine 5, 8k cinematic",
    motion_dynamics: "Lightning strike on intervention moment, slow-motion currency transformation, floating camera around torii gate, particle fire representing volatility"
  },
  {
    id: "vid_11",
    asset_pair: "SPY",
    trade_bias: "LONG",
    viral_script: {
      hook: "SPY está en un mega-order block que ningún trader minorista está observando. El institucional está stacking.",
      body: "El rango de congestión en 502-504 fue validado por 6 semanas de price action. El sweep de 500.50 liquidó los shorts. El FVG en 503.20 es tu entry zone. Los opciones flow muestra call sweep en 510. La ecuación es simple.",
      call_to_action: "El mercado sube en línea recta el 80% del tiempo. Copia el long en NexusTrade. Link en bio."
    },
    visual_prompt: "SPY ETF chart as massive skyscraper being constructed, institutional trading algorithms as robotic workers, NYSE floor transformed into futuristic trading platform, holographic price levels as building floors, cyberpunk New York skyline, Unreal Engine 5, 8k photorealistic",
    motion_dynamics: "Time-lapse construction of building representing accumulation, camera rise through floors as price increases, particle sparks on order block levels, smooth dolly zoom on breakout"
  },
  {
    id: "vid_12",
    asset_pair: "AAPL",
    trade_bias: "SHORT",
    viral_script: {
      hook: "Apple acaba de quebrar un soporte crítico. Pero esto no es venta. Es la trampa más grande del año.",
      body: "El order block bullish entre 178-180 fue displacado con gap down. El liquidity sweep debajo de 175 fue absorbido. El FVG bearish en 177.50 aún espera fill. Los fundamentos no importan: la estructura sí.",
      call_to_action: "Apple es el activo más manipulado por earnings. No caigas en la trampa. NexusTrade link en bio."
    },
    visual_prompt: "Apple logo with bite mark revealing circuit board interior, stock chart morphing into bitten apple core, holographic iPhone displaying candlesticks, tech company buildings transforming into data centers, cyberpunk Silicon Valley, Unreal Engine 5, 8k cinematic",
    motion_dynamics: "Bite animation revealing inner structure, glitch effect on gap down, slow-motion data flow visualization, particle system for stock movement"
  },
  {
    id: "vid_13",
    asset_pair: "NVDA",
    trade_bias: "LONG",
    viral_script: {
      hook: "NVIDIA está en modo acumulación institucional. La manipulación de precio que ves es el setup perfecto.",
      body: "El order block semanal en 780-800 holding con precisión quirúrgica. El sweep de 775 validó la zona. El FVG en 815 aún unfilled. Los inflows de ETF están en máximo de 6 meses. El AI trade no ha terminado.",
      call_to_action: "La narrativa de IA va a existir por 5 años mínimo. Copia el long en NexusTrade. Link en bio."
    },
    visual_prompt: "NVIDIA green logo transforming into neural network brain, GPU chips stacking into holographic mountain, AI neurons firing on stock chart, chip wafer as price structure, cyberpunk tech laboratory, green and gold data streams, Unreal Engine 5, 8k photorealistic",
    motion_dynamics: "Neural network activation synced with price, slow-motion chip stacking animation, particle fireworks on breakout, camera dive into data center"
  },
  {
    id: "vid_14",
    asset_pair: "SPY",
    trade_bias: "SHORT",
    viral_script: {
      hook: "El S&P 500 está formando una distribución institucional masiva. Los indices van a drop 15% antes de navidad.",
      body: "El order block bearish en 518-520 fue validated. El displacement bajo 515 confirma debilidad. El FVG en 516.80 es zona de short. La correlation con treasuries está quebrando. El risk-off está comenzando.",
      call_to_action: "La temporada alta de distribución empezó. Copia el short en NexusTrade. Link en bio."
    },
    visual_prompt: "Wall Street bull statue transforming into bear, SPY chart as collapsing skyscraper, institutional traders as chess masters, holographic red arrows dominating the screen, cyberpunk Manhattan skyline at dusk, Unreal Engine 5, 8k cinematic",
    motion_dynamics: "Statue transformation time-lapse, building collapse effect on breakdown, slow-motion chess pieces falling, camera pan across market fear landscape"
  },
  {
    id: "vid_15",
    asset_pair: "TSLA",
    trade_bias: "SHORT",
    viral_script: {
      hook: "Tesla está en territorio de manipulación pura. El Musk sentiment trade está en su fase final de distribución.",
      body: "El order block en 245-248 holding hace 8 semanas. El liquidity sweep sobre 260 fue el climactic top. El FVG en 252 ofrece short entry. Los short interest en mínimos de 3 años. La squeeze está servida.",
      call_to_action: "Cuando el short interest es mínimo, el squeeze inverso es inevitable. NexusTrade link en bio."
    },
    visual_prompt: "Tesla logo as lightning bolt striking charging station, Elon Musk silhouette as market puppet master, stock chart as electric guitar string vibration, Tesla factory as empty warehouse, cyberpunk desert charging facility, neon blue and orange, Unreal Engine 5, 8k photorealistic",
    motion_dynamics: "Lightning strike on climactic top, guitar string vibration on price movement, slow-motion empty factory tour, particle discharge representing volatility"
  },
  {
    id: "vid_16",
    asset_pair: "EDUCATIONAL",
    trade_bias: "EDUCATIONAL",
    viral_script: {
      hook: "Un Fair Value Gap no es un gap. Es un imbalance de órdenes que el precio tiene que fillear. Punto.",
      body: "El FVG ocurre cuando 3 velas crean un gap entre el high de la primera y el low de la tercera. Ese espacio representa órdenes que quedaron unfilled. El precio siempre vuelve a esos gaps. Siempre. Es física de mercado.",
      call_to_action: "El FVG es tu mapa. Memoriza este formato. NexusTrade tiene el tool integrado. Link en bio."
    },
    visual_prompt: "Fair Value Gap visualized as bridge with missing planks, price action as car driving over incomplete bridge, holographic order book imbalance, architectural blueprint aesthetic, floating candlesticks with glowing gaps, cyberpunk construction site, Unreal Engine 5, 8k cinematic",
    motion_dynamics: "Car driving and falling into gap, slow-motion gap reveal, bridge construction animation, particle dust on imbalance zone"
  },
  {
    id: "vid_17",
    asset_pair: "EDUCATIONAL",
    trade_bias: "EDUCATIONAL",
    viral_script: {
      hook: "Un Order Block no es soporte ni resistencia. Es la última vela bull antes de un displacement. Y eso lo cambia todo.",
      body: "El OB es donde el institucional dejó órdenes. El precio respetará esa zona porque reconoce la presencia del big money. Un OB bullish tiene cuerpo verde. Un OB bearish tiene cuerpo rojo. El OB es tu evidencia.",
      call_to_action: "El OB te dice dónde está parked el institucional. Aprende a leerlo. NexusTrade. Link en bio."
    },
    visual_prompt: "Order block as parking garage entrance with institutional car parked, candlesticks as parking meters, holographic zones marking institutional presence, underground trading bunker aesthetic, security cameras watching price zones, cyberpunk underground facility, Unreal Engine 5, 8k photorealistic",
    motion_dynamics: "Car headlight sweep on price approach, security camera rotation, slow-motion price parking animation, particle glow on institutional zone"
  },
  {
    id: "vid_18",
    asset_pair: "EDUCATIONAL",
    trade_bias: "EDUCATIONAL",
    viral_script: {
      hook: "El retail pierde el 89% de las veces. No por falta de skill. Por falta de información que los institucionales sí tienen.",
      body: "El institucional ve tu stop hunt en tiempo real. Ve tus margin calls antes de que ocurran. Ve tus posiciones a través de los reports de brokers. El retail opera con las manos atadas. El SMC te da las tijeras.",
      call_to_action: "La información es asimétrica. Cierra la brecha con NexusTrade. Link en bio. Education es edge."
    },
    visual_prompt: "Retail trader as blindfolded figure vs institutional trader with 360 vision headset, asymmetric information visualized as one-way mirror, holographic market data being selectively revealed, surveillance room aesthetic, cyberpunk corporate headquarters, Unreal Engine 5, 8k cinematic",
    motion_dynamics: "Blindfold removal transition, mirror reveal effect, slow-motion surveillance feed, particle veil lifting on education"
  },
  {
    id: "vid_19",
    asset_pair: "EDUCATIONAL",
    trade_bias: "EDUCATIONAL",
    viral_script: {
      hook: "El Liquidity Sweep es la herramienta favorita de los market makers para cazar tu stop. Y tú no lo ves venir.",
      body: "El sweep ocurre cuando el precio busca liquidity sobre highs o bajo lows antes de reverse. Esos niveles están llenos de stops de retail. El institucional sabe exactamente dónde están. Tu stop loss es su fuel.",
      call_to_action: "El sweep no es tu enemigo. Es tu señal. Identifica la pool, espera el sweep, opera el reversal. NexusTrade. Link en bio."
    },
    visual_prompt: "Liquidity pool as aquarium with shark circling retail stop loss as bait fish, price action as fishing line being pulled, market maker as invisible angler, underwater trading floor, holographic stop loss zones as fish traps, cyberpunk ocean floor facility, Unreal Engine 5, 8k photorealistic",
    motion_dynamics: "Shark approach animation on sweep, underwater camera movement, slow-motion bait taken effect, bubble visualization on stop loss trigger"
  },
  {
    id: "vid_20",
    asset_pair: "EDUCATIONAL",
    trade_bias: "EDUCATIONAL",
    viral_script: {
      hook: "La mentira del retail trading: 'Buy the dip'. Esto es lo que el institucional realmente hace en cada dip.",
      body: "El institucional no compra el dip. El institucional compra el liquidity sweep que crea el dip. Hay una diferencia de semanas entre tu entry y el suyo. El SMC te enseña a ver el sweep antes de que ocurra.",
      call_to_action: "Stop buying tops. Start identifying sweeps. El NexusTrade playbook completo en bio. Link."
    },
    visual_prompt: "Retail trader diving into trap as institutional trader watches from above, iceberg underwater structure with tip being retail visible portion, price chart as iceberg cross-section, market maker as icebreaker ship, holographic trade markers, cyberpunk arctic research station, Unreal Engine 5, 8k cinematic",
    motion_dynamics: "Diver entering trap animation, iceberg cross-section reveal, ship breakthrough effect, slow-motion underwater camera following price"
  }
];
