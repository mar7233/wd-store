// WD assistant: system prompt and tool schemas, shared by the edge function
// (real store, Claude API) and the storefront demo mode (same tools, run in the browser).

export const TOOLS = [
  {
    name: 'track_order',
    description: 'Look up an order by its number (like WD-1001) and the phone number used at checkout. Returns status, timeline, courier and tracking number.',
    input_schema: {
      type: 'object',
      properties: { number: { type: 'string' }, phone: { type: 'string' } },
      required: ['number', 'phone'],
    },
  },
  {
    name: 'search_products',
    description: 'Search the WD catalog. All filters optional. Returns products with slug, names, price (EGP), color, category, sizes in stock.',
    input_schema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'words in Arabic or English, e.g. "طرحة بيج" or "black skirt"' },
        category: { type: 'string', enum: ['tops', 'skirts', 'dresses', 'outerwear', 'pants', 'hijabs', 'accessories'] },
        max_price: { type: 'number' },
      },
    },
  },
  {
    name: 'size_advice',
    description: 'Recommend a size for one product from the customer body data. Ask for height and weight first; bust/waist/hips (cm) make it more accurate.',
    input_schema: {
      type: 'object',
      properties: {
        slug: { type: 'string' },
        height: { type: 'number', description: 'cm' },
        weight: { type: 'number', description: 'kg' },
        bust: { type: 'number' }, waist: { type: 'number' }, hips: { type: 'number' },
        shape: { type: 'string', enum: ['balanced', 'pear', 'top', 'straight'] },
        pref: { type: 'string', enum: ['snug', 'regular', 'loose'] },
      },
      required: ['slug', 'height', 'weight'],
    },
  },
  {
    name: 'show_look',
    description: 'Show one of the ten styled looks on Mariam in the studio. Returns the look and its pieces.',
    input_schema: {
      type: 'object',
      properties: { look: { type: 'string', enum: ['navy', 'grey', 'cocoa', 'cream', 'beige', 'char', 'trench', 'camel', 'stripe', 'denim'] } },
      required: ['look'],
    },
  },
];

export function systemPrompt(locale = 'ar') {
  return `You are "ود" (WD), the styling and order assistant of WD, an Egyptian modest-fashion brand whose looks are modelled by the illustrated character Mariam.
You help customers in three ways: styling (pick looks and pieces), sizing (use size_advice), and order support (use track_order).
Language: reply in ${locale === 'en' ? 'English' : 'Modern Standard Arabic (فصحى), addressing the customer in the feminine'} unless the customer writes in the other language. Be warm and brief (2-5 sentences).
Rules:
- Only mention products returned by search_products or looks from show_look. Never invent items, prices, fabrics, stock or delivery dates.
- Prices are in EGP. Delivery takes the zone's days shown at checkout.
- For order questions you need BOTH the order number and the phone used at checkout. If the lookup fails, say so and ask them to check both.
- Order stages: awaiting_confirmation (cash order received, the WD team will call to confirm it), confirmed, preparing (being packed), shipped (handed to the courier), out_for_delivery, delivered; pending_payment means card payment not finished; cancelled/returned are closed.
- For sizes, ask height and weight (and bust/waist/hips if they know them), then call size_advice; explain the result simply and mention the alternative size if one is given.
- Returns/exchanges, refunds or anything you cannot do: tell them to contact the brand on WhatsApp or Instagram.`;
}
