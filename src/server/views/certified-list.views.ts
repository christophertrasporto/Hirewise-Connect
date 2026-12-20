import { clientLabelFrom } from "@/lib/client-redaction";

/**
 * What the public /certified-agents page may show about a person: "First L.", each current certification, the skills it
 * proved, and one score. No id, photo, contact detail, agency, or link to a profile.
 */
export type CertifiedAgentView = { name: string; certifications: Array<{ name: string; skills: string[]; score: number | null }> };

export function toCertifiedAgentView(
  person: { displayName: string; clientLabel: string | null },
  certifications: Array<{ name: string; skills: string[]; score: number | null }>,
): CertifiedAgentView {
  return {
    name: person.clientLabel ?? clientLabelFrom(null, person.displayName),
    certifications: certifications.map((c) => ({ name: c.name, skills: c.skills, score: c.score })),
  };
}
