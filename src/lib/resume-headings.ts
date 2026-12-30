// The headings a resume's sections start with, in English and French (hunt).
// Shared by the PDF reading, which needs them to find a sidebar, and the
// reading without AI.

export type ResumeSection =
  | "summary"
  | "contact"
  | "experience"
  | "volunteering"
  | "education"
  | "skills"
  | "projects"
  | "certifications"
  | "languages"
  | "references"
  | "publications"
  | "other";

/** Headings, lower case, without accents and punctuation, to the section they start. */
const HEADINGS: readonly [RegExp, ResumeSection][] = [
  [/^(?:(?:professional|career|executive|personal) )?(?:summary|profile|objective|statement|overview)$|^about(?: me)?$|^profil(?: professionnel)?$|^a propos(?: de moi)?$|^objectif(?: professionnel)?$/, "summary"],
  [/^(?:contacts?|contact (?:details|information|info|me)|personal (?:details|information|info|data)|links|coordonnees|informations personnelles)$/, "contact"],
  [/^(?:(?:professional|work|working|relevant|employment|career) )?(?:experience|experiences|history|employment)(?: history)?$|^work$|^(?:professional|work(?:ing)?|employment) (?:background|record)$|^(?:experiences? professionnelles?|parcours professionnel)$/, "experience"],
  [/^volunteer(?:ing)?(?: experiences?| work)?$|^community(?: service| involvement)?$|^benevolat$/, "volunteering"],
  [/^(?:education|education and (?:training|qualifications)|(?:education(?:al)?|academic) (?:background|qualifications?|history)|academics|qualifications|formations?(?: academiques?)?|parcours academique|etudes)$/, "education"],
  [/^(?:(?:technical|core|key|professional|personal|computer|it|other|soft) )?(?:skills|competencies|competences|expertise)(?: and (?:tools|abilities|competencies|technologies))?$|^technolog(?:y|ies)(?: stack)?$|^tech stack$|^tools(?: and technologies)?$|^competences(?: (?:cles|techniques))?$/, "skills"],
  [/^(?:(?:personal|selected|key|side|academic|notable) )?projects$|^projets$/, "projects"],
  [/^(?:certifications?|certificates?|licen[cs]es?(?: and certifications?)?|certifications? and (?:awards|training|courses)|courses|training|trainings|training and certifications?|certificats)$/, "certifications"],
  [/^languages?(?: spoken| skills| proficiency)?$|^langues$/, "languages"],
  [/^(?:professional )?(?:references?|referees?)$/, "references"],
  [/^publications?$/, "publications"],
  [/^(?:awards|honou?rs|achievements|interests|hobbies|hobbies and interests|all links|activities|leadership|declaration|centres d interet|loisirs)$/, "other"],
];

/** The section a line heads, or null when it isn't a heading. */
export function headingOf(line: string): ResumeSection | null {
  const text = line
    .replace(/^#+\s*/, "")
    .replace(/[*_:]+/g, "")
    .replace(/&/g, "and")
    .replace(/['’]/g, " ")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
  if (!text || text.length > 40) return null;
  for (const [pattern, section] of HEADINGS) if (pattern.test(text)) return section;
  return null;
}
