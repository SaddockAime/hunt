import type { Metadata } from "next";

import { isAiConfigured } from "@/lib/ai/config";
import { listDocumentSets } from "@/lib/document-sets";
import { defaultLetterTemplate } from "@/lib/letter-template";
import { listProfiles, openProfileId } from "@/lib/profiles";
import { loadSettings } from "@/lib/settings-data";

import { DocumentsScreen } from "./documents-screen";

export const metadata: Metadata = { title: "Documents" };

/** hunt: Documents. A resume and cover letter for a kind of role, saved in a list, without a posting or an application. */
export default async function DocumentsPage() {
  const [sets, profiles, defaultProfileId, settings, aiReady] = await Promise.all([listDocumentSets(), listProfiles(), openProfileId(), loadSettings(), isAiConfigured()]);
  return (
    <DocumentsScreen
      sets={sets.map((set) => ({ ...set, updatedAt: set.updatedAt.toISOString() }))}
      profiles={profiles}
      defaultProfileId={defaultProfileId}
      defaultTone={settings.defaultTone}
      defaultWrite={settings.documentsToWrite}
      docLanguage={settings.docLanguage}
      template={settings.letterTemplate ?? defaultLetterTemplate(settings.docLanguage)}
      aiReady={aiReady}
    />
  );
}
