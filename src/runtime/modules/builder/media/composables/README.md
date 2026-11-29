# builder/media/composables

| File                            | Purpose                                                                                                                                         |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `useMediaUpload.ts`             | Uploading files into the media gallery: the limits out of the app config, validating the type and the size, the media store                     |
| `useSchemaImageResolver.ts`     | Resolving the images of an imported JSON schema: the modal of the choice (keep / stand-in)                                                      |
| `useMediaCategoryActions.ts`    | Creating, renaming and deleting the folders (categories) of the media library: the write flags, the deletion choice, the text of the outcome    |
| `useMediaGalleryFileDrop.ts`    | The file receiver of the gallery: the counter of the dragged files, `drop`, the safeguard against a stuck overlay                               |
| `useMediaMetaDrafts.ts`         | The drafts of the name and the alt of the selected file: a commit when the focus leaves, the input protected from the server's responses        |
| `useMediaGalleryRovingFocus.ts` | The single tab stop of the gallery grid: the active option, its fallback after a filter, the tie to the selected file                           |
| `useMediaGallerySurface.ts`     | The model shared by the modal and the dashboard section: the folders lit by a search, the files of the open level, the actions over the folders |
| `useMediaItemMove.ts`           | Moving a file into a folder (a PATCH of its category); a drop onto its own folder sends nothing                                                 |
| `useMediaFolderDropTargets.ts`  | Folders as targets of a moved file: one highlighted target per surface, internal moves only, the reset on `dragend`                             |
| `useMediaGalleryViewMode.ts`    | The view of the library (grid or table) and the order of the files, remembered by the browser for the whole library                             |
| `useMediaCategorySelect.ts`     | The folder selector of a file: the options with "No folder" first, the value shown, an empty string turned into "no folder"                     |
| `useMediaItemTrash.ts`          | Moving a file to the trash with no confirmation, and the offer to take it back that the surface draws as a toast                                |
| `useMediaSectionTrash.ts`       | The trash as the dashboard section sees it from the outside: the count of its entry, the footer line, the offer to open it after a deletion     |
| `useMediaUrlCopy.ts`            | Copying the URL of a file for the details panel and the meta panel: the clipboard, the message of success or of a refusal                       |
