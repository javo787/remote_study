import { randomUUID } from "expo-crypto";
import { File, Paths, UploadType } from "expo-file-system";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import { Offline } from "../core/api";
import type { Files } from "../core/homework";

/** A notebook page stays readable at this width, and is small enough for a weak line. */
const WIDTH = 1600;
/** The site shows profile photos at 256 px; twice that keeps them sharp. */
const AVATAR = 512;

export const files: Files = {
  async upload(uri, ticket) {
    let status: number;
    try {
      ({ status } = await new File(uri).upload(ticket.url, { uploadType: UploadType.MULTIPART, fieldName: "file", mimeType: "image/jpeg", parameters: ticket.fields }));
    } catch {
      throw new Offline();
    }
    // Whatever the reason, the photo is not up: keep the draft queued and try again later.
    if (status !== 200) throw new Offline();
  },
  discard(uri) {
    try {
      const file = new File(uri);
      if (file.exists) file.delete();
    } catch {
      /* the system has already cleared it */
    }
  },
};

/**
 * Takes or picks photos of the student's work and keeps small copies in the app's own folder, so they are still there
 * days later, when there is a connection. `"denied"`: the camera was not allowed.
 */
export async function pickPhotos(from: "camera" | "library", room: number): Promise<string[] | "denied"> {
  if (from === "camera" && !(await ImagePicker.requestCameraPermissionsAsync()).granted) return "denied";
  const picked =
    from === "camera"
      ? await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 1 })
      : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 1, allowsMultipleSelection: room > 1, selectionLimit: room });
  if (picked.canceled) return [];

  const out: string[] = [];
  for (const asset of picked.assets.slice(0, room)) {
    const work = ImageManipulator.manipulate(asset.uri);
    if (asset.width > WIDTH) work.resize({ width: WIDTH });
    const small = await (await work.renderAsync()).saveAsync({ compress: 0.7, format: SaveFormat.JPEG });
    const kept = new File(Paths.document, `work-${randomUUID()}.jpg`);
    await new File(small.uri).copy(kept);
    out.push(kept.uri);
  }
  return out;
}

/**
 * A square picture for the profile, cropped by the student in the phone's own editor. `null`: they closed the window;
 * `"denied"`: the camera was not allowed.
 */
export async function pickAvatar(from: "camera" | "library"): Promise<string | null | "denied"> {
  if (from === "camera" && !(await ImagePicker.requestCameraPermissionsAsync()).granted) return "denied";
  const options: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], quality: 1, allowsEditing: true, aspect: [1, 1] };
  const picked = from === "camera" ? await ImagePicker.launchCameraAsync({ ...options, cameraType: ImagePicker.CameraType.front }) : await ImagePicker.launchImageLibraryAsync(options);
  const asset = picked.assets?.[0];
  if (picked.canceled || !asset) return null;

  const work = ImageManipulator.manipulate(asset.uri);
  // The editor's crop is square where the phone offers one; where it does not, the middle is taken.
  const side = Math.min(asset.width, asset.height);
  if (asset.width !== asset.height) work.crop({ originX: Math.floor((asset.width - side) / 2), originY: Math.floor((asset.height - side) / 2), width: side, height: side });
  if (side > AVATAR) work.resize({ width: AVATAR, height: AVATAR });
  return (await (await work.renderAsync()).saveAsync({ compress: 0.8, format: SaveFormat.JPEG })).uri;
}
