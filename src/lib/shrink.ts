// Förminskar i webbläsaren, så att stora mobilbilder går snabbt att skicka.
export async function shrink(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("tom bild"))), "image/jpeg", 0.86));
}

export async function imageForm(file: File) {
  const form = new FormData();
  form.set("bild", await shrink(file), "bild.jpg");
  return form;
}
