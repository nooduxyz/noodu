import { BRAND, CHAIN, TOKEN, hasGithub } from "@/config/brand";
import { POOL_TOKEN, POWERS, USDG, poolSentence } from "@/config/contracts";
import { ROUTES } from "@/config/nav";
import { CAPS, HIDDEN_FACTS, ISSUER_POWER, LINK_WARNING, LIST_CHECK, LIST_GAP, LOSSES, NO_SCREENING, NOT_REVIEWED, PUBLIC_FACTS, RETRY_RULE, STATUS_LINE } from "@/lib/copy";

export const dynamic = "force-static";

export function GET() {
  const list = (items: readonly string[]) => items.map((l) => `- ${l}`).join("\n");
  const text = `# ${BRAND.name}

> ${BRAND.slogan}

${BRAND.description}

- Status: ${STATUS_LINE} ${NOT_REVIEWED}
- Chain: ${CHAIN.name} (id ${CHAIN.id})
- Contract: ${poolSentence()}
- Token of the pool: ${POOL_TOKEN.symbol} (${USDG}), not ours
- Proofs: UltraHonk with zero knowledge, circuits in Noir, made in the browser
- Token: ${TOKEN.isLive ? `${BRAND.symbol} ${BRAND.ca}` : `${BRAND.symbol} is not launched; it has no address yet`}. The app does not need it.
${BRAND.hasX ? `- X: ${BRAND.x}\n` : ""}${hasGithub ? `- Source: ${BRAND.github}\n` : ""}
## Public

${list(PUBLIC_FACTS.map((f) => `${f.title}: ${f.body}`))}

## Not published

${list(HIDDEN_FACTS.map((f) => `${f.title}: ${f.body}`))}

## Limits

${list([LINK_WARNING, CAPS, ISSUER_POWER, NO_SCREENING, LIST_CHECK, LIST_GAP, RETRY_RULE])}

## Ways to lose a balance

${list(LOSSES)}

## Who controls it

${list(POWERS.map((p) => `${p.who}: ${p.can}`))}

## Pages

${list(ROUTES.map((r) => `${BRAND.url}${r === "/" ? "" : r}`))}
- ${BRAND.url}/api/proof, /api/events, /api/health (JSON)
`;
  return new Response(text, { headers: { "content-type": "text/plain; charset=utf-8" } });
}
