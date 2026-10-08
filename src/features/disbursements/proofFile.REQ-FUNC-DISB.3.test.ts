import { describe, expect, it, vi } from "vitest";
import {
  ACCEPTED_PROOF_TYPES,
  formatFileSize,
  inspectProofFile,
  PROOF_MAX_BYTES,
  readBytes,
  sniffProofKind,
} from "./proofFile";

const PDF = [0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34];
const JPEG = [0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46];
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const EXE = [0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00, 0x00, 0x00]; // "MZ" header

const file = (bytes: number[], name: string, type: string) =>
  new File([new Uint8Array(bytes)], name, { type });

describe("inspectProofFile accepts PDF, JPEG and PNG only (REQ-FUNC-DISB.3)", () => {
  it.each([
    [PDF, "receipt.pdf", "application/pdf", "pdf"],
    [JPEG, "photo.jpg", "image/jpeg", "jpeg"],
    [JPEG, "photo.jpeg", "image/jpeg", "jpeg"],
    [PNG, "scan.png", "image/png", "png"],
    [PNG, "scan.PNG", "image/png", "png"],
  ])("accepts %#: %s", async (bytes, name, type, kind) => {
    expect(await inspectProofFile(file(bytes, name, type))).toEqual({ ok: true, kind });
  });

  it("falls back to the extension when the browser gives no MIME type", async () => {
    expect(await inspectProofFile(file(PDF, "receipt.pdf", ""))).toEqual({ ok: true, kind: "pdf" });
    expect(await inspectProofFile(file(PNG, "receipt.png", "application/octet-stream"))).toEqual({
      ok: true,
      kind: "png",
    });
  });

  it("catches a renamed .exe sent as .pdf, with or without a PDF MIME type", async () => {
    expect(await inspectProofFile(file(EXE, "invoice.pdf", "application/pdf"))).toEqual({ ok: false, reason: "wrong-type" });
    expect(await inspectProofFile(file(EXE, "invoice.pdf", ""))).toEqual({ ok: false, reason: "wrong-type" });
  });

  it("refuses an extension and MIME type that are not accepted, even with valid bytes", async () => {
    expect(await inspectProofFile(file(PDF, "notes.txt", "text/plain"))).toEqual({ ok: false, reason: "wrong-type" });
    expect(await inspectProofFile(file(PDF, "noextension", ""))).toEqual({ ok: false, reason: "wrong-type" });
  });

  it("refuses mismatched MIME type and bytes in both directions", async () => {
    expect(await inspectProofFile(file(PNG, "a.pdf", "application/pdf"))).toEqual({ ok: false, reason: "wrong-type" });
    expect(await inspectProofFile(file(PDF, "a.png", "image/png"))).toEqual({ ok: false, reason: "wrong-type" });
    expect(await inspectProofFile(file(JPEG, "a.png", "image/png"))).toEqual({ ok: false, reason: "wrong-type" });
  });

  it("refuses an empty file first", async () => {
    expect(await inspectProofFile(file([], "empty.pdf", "application/pdf"))).toEqual({ ok: false, reason: "empty" });
  });

  it("accepts exactly PROOF_MAX_BYTES and rejects one byte more (10 MB assumption)", async () => {
    expect(PROOF_MAX_BYTES).toBe(10 * 1024 * 1024);
    const exact = new Uint8Array(PROOF_MAX_BYTES);
    exact.set(PDF);
    expect(await inspectProofFile(new File([exact], "big.pdf", { type: "application/pdf" }))).toEqual({
      ok: true,
      kind: "pdf",
    });
    const over = new Uint8Array(PROOF_MAX_BYTES + 1);
    over.set(PDF);
    expect(await inspectProofFile(new File([over], "big.pdf", { type: "application/pdf" }))).toEqual({
      ok: false,
      reason: "too-large",
    });
  });

  it("only the header bytes are read", async () => {
    const spy = vi.spyOn(File.prototype, "slice");
    await inspectProofFile(file(PDF, "a.pdf", "application/pdf"));
    expect(spy).toHaveBeenCalledWith(0, 8);
  });

  it("lists exactly the accepted MIME types", () => {
    expect(Object.keys(ACCEPTED_PROOF_TYPES).sort()).toEqual(["application/pdf", "image/jpeg", "image/jpg", "image/png"]);
  });
});

describe("sniffProofKind", () => {
  it("recognises the three signatures and nothing else", () => {
    expect(sniffProofKind(new Uint8Array(PDF))).toBe("pdf");
    expect(sniffProofKind(new Uint8Array(JPEG))).toBe("jpeg");
    expect(sniffProofKind(new Uint8Array(PNG))).toBe("png");
    expect(sniffProofKind(new Uint8Array(EXE))).toBeNull();
    expect(sniffProofKind(new Uint8Array([0x25, 0x50, 0x44, 0x46]))).toBeNull(); // %PDF without the dash
    expect(sniffProofKind(new Uint8Array([]))).toBeNull();
  });
});

describe("readBytes works with and without Blob.arrayBuffer (jsdom check)", () => {
  it("uses arrayBuffer when present", async () => {
    expect(Array.from(await readBytes(new Blob([new Uint8Array([1, 2, 3])])))).toEqual([1, 2, 3]);
  });

  it("falls back to FileReader when arrayBuffer is missing", async () => {
    class FakeReader {
      result: ArrayBuffer | null = null;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      readAsArrayBuffer() {
        this.result = new Uint8Array([9, 8, 7]).buffer;
        queueMicrotask(() => this.onload?.());
      }
    }
    vi.stubGlobal("FileReader", FakeReader);
    const noArrayBuffer = { arrayBuffer: undefined } as unknown as Blob;
    expect(Array.from(await readBytes(noArrayBuffer))).toEqual([9, 8, 7]);
    vi.unstubAllGlobals();
  });
});

describe("formatFileSize", () => {
  it("shows KB below 1 MB and MB from 1 MB", () => {
    expect(formatFileSize(1)).toBe("1 KB");
    expect(formatFileSize(1536)).toBe("2 KB");
    expect(formatFileSize(5 * 1024 * 1024)).toBe("5.0 MB");
  });
});
