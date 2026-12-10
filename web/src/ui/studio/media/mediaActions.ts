// The media library's entries for the editor's menu bar and keyboard (the
// shell's action list, shell/actions.ts): import files, export the video, save
// the current picture, preview the selected file and show its properties. The
// keys come from the shell's keymap, never from here.
import { t } from "../../../i18n";

/** The shape of the shell's StudioAction that these entries use (they are passed straight into its action list). */
export interface MediaAction {
  id: string;
  label: string;
  /** Icon of the header button (an IconName of studioIcons). */
  icon?: "import";
  menu?: "file" | "view";
  group?: string;
  run: () => void;
  enabled?: boolean;
  desc?: string;
}

export interface MediaActionContext {
  importFiles: () => void;
  openExport: () => void;
  saveFrame: () => void;
  /** Preview and properties of the file selected in the library; unset while none is. */
  previewFile?: () => void;
  fileProperties?: () => void;
  canExport: boolean;
}

export function mediaActions(c: MediaActionContext): MediaAction[] {
  return [
    { id: "importFiles", label: t("Dateien importieren …"), icon: "import", menu: "file", group: "media", run: c.importFiles, desc: t("Videos, Musik, Sprachaufnahmen und Bilder in die Medienbibliothek holen") },
    { id: "exportVideo", label: t("Video exportieren …"), menu: "file", group: "export", run: c.openExport, enabled: c.canExport },
    { id: "saveFrame", label: t("Aktuelles Bild speichern"), menu: "file", group: "export", run: c.saveFrame, enabled: c.canExport, desc: t("Das Bild an der Abspielposition als PNG") },
    // Only offered when a library panel can answer them.
    ...(c.previewFile ? [{ id: "previewFile", label: t("Datei-Vorschau"), menu: "file" as const, group: "media", run: c.previewFile }] : []),
    ...(c.fileProperties ? [{ id: "fileProperties", label: t("Datei-Eigenschaften"), menu: "file" as const, group: "media", run: c.fileProperties }] : []),
  ];
}
