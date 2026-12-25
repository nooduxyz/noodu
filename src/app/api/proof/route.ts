import { BRAND, CHAIN } from "@/config/brand";
import { DEPLOYED, EVIDENCE_TXS, PAYOUT_VERIFIER, POOL_ADDRESS, POWERS, RULES, TOKEN_ADDRESS, TRANSFER_VERIFIER, poolLive } from "@/config/contracts";
import creation from "@/lib/contracts/creation.json";
import { CAPS, ISSUER_POWER, LINK_WARNING, NO_SCREENING, NOT_REVIEWED, PUBLIC_FACTS, STATUS_LINE } from "@/lib/copy";
import { allowPublic, tooMany } from "@/lib/guard";
import { poolTotals } from "@/lib/server/events";
import { ok } from "@/lib/server/respond";
import { getStore } from "@/lib/server/store";
import files from "@/lib/zk/files.json";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/* GET /api/proof: what the site claims, with the address, hash or number behind it. */
export async function GET(request: Request) {
  if (!(await allowPublic(getStore(), request, "proof", 30, 600))) return tooMany();
  return ok({
    project: BRAND.name,
    what: BRAND.description,
    status: `${STATUS_LINE} ${NOT_REVIEWED}`,
    chain: { name: CHAIN.name, id: CHAIN.id },
    contracts: {
      deployed: poolLive(),
      pool: POOL_ADDRESS || null,
      token: TOKEN_ADDRESS,
      transferVerifier: TRANSFER_VERIFIER || null,
      payoutVerifier: PAYOUT_VERIFIER || null,
      deployTx: DEPLOYED.deployTx || null,
      creationCodeSha256: Object.fromEntries(creation.map((c) => [c.name, c.sha256])),
      rules: RULES,
      powers: POWERS,
    },
    proofs: { system: "UltraHonk with zero knowledge (Barretenberg, bb.js 5.3.0)", circuits: files.circuits, files: files.files },
    totals: await poolTotals(),
    evidenceTxs: EVIDENCE_TXS,
    limits: [LINK_WARNING, CAPS, ISSUER_POWER, NO_SCREENING, ...PUBLIC_FACTS.map((f) => `${f.title}: ${f.body}`)],
  });
}
