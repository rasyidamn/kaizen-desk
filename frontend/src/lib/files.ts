/** Validasi sisi klien (server tetap memvalidasi isi file). */
export function checkFiles(files: File[], allowed: string[], maxMb: number): { ok: File[]; errors: string[] } {
  const ok: File[] = []
  const errors: string[] = []
  for (const f of files) {
    const ext = f.name.includes(".") ? f.name.slice(f.name.lastIndexOf(".")).toLowerCase() : ""
    if (!allowed.includes(ext)) errors.push(`${f.name}: tipe ${ext || "tanpa ekstensi"} tidak diizinkan (${allowed.join(", ")})`)
    else if (f.size > maxMb * 1024 * 1024) errors.push(`${f.name}: lebih dari ${maxMb} MB`)
    else ok.push(f)
  }
  return { ok, errors }
}

/** Gambar dari clipboard selalu bernama "image.png" → beri nama yang bisa dibedakan. */
export function namePastedImage(f: File, now = new Date()): File {
  const ext = f.type === "image/jpeg" ? "jpg" : "png"
  const p = (n: number) => String(n).padStart(2, "0")
  const stamp = `${now.getFullYear()}${p(now.getMonth() + 1)}${p(now.getDate())}-${p(now.getHours())}${p(now.getMinutes())}${p(now.getSeconds())}`
  return new File([f], `screenshot-${stamp}.${ext}`, { type: f.type || "image/png" })
}

export function isImage(f: File) {
  return f.type === "image/png" || f.type === "image/jpeg"
}
