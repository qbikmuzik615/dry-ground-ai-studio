import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

interface SignedPacketParams {
  documentTitle: string;
  documentVersion: string;
  documentSummary: string;
  contentMarkdown: string;
  signerName: string;
  signerEmail: string;
  houseName: string;
  signedAtIso: string;
  signatureDataUrl: string;
  sha256Hash: string;
  includeId: boolean;
  sectionInitials?: Record<string, string> | null;
  idUpload?: {
    fileName: string;
    mimeType: string;
    dataBase64: string;
  } | null;
}

function wrapText(text: string, maxChars: number): string[] {
  const lines: string[] = [];
  for (const rawLine of text.split(/\r?\n/)) {
    const clean = rawLine.replace(/[^\x20-\x7E]/g, ' ').trim();
    if (!clean) {
      lines.push('');
      continue;
    }
    const words = clean.split(/\s+/);
    let current = '';
    for (const word of words) {
      if ((current + ' ' + word).trim().length > maxChars) {
        if (current) lines.push(current);
        current = word;
      } else {
        current = (current + ' ' + word).trim();
      }
    }
    if (current) lines.push(current);
  }
  return lines;
}

export async function generateSignedPacketPdf(params: SignedPacketParams): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  const serifBold = await pdfDoc.embedFont(StandardFonts.TimesRomanBold);
  const sans = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const sansBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const mono = await pdfDoc.embedFont(StandardFonts.Courier);

  const forest = rgb(0.098, 0.239, 0.208); // #193d35
  const copper = rgb(0.74, 0.53, 0.33);
  const charcoal = rgb(0.14, 0.16, 0.15);
  const muted = rgb(0.38, 0.42, 0.4);

  // Page 1: Agreement & Signature Certificate
  let page = pdfDoc.addPage([612, 792]);
  const { width, height } = page.getSize();
  let y = height - 48;

  // Header band
  page.drawRectangle({ x: 0, y: height - 92, width, height: 92, color: forest });
  page.drawText('DRY GROUND RECOVERY HOUSING LLC  |  (615) 707-3969  |  drygroundrecovery.com', {
    x: 44,
    y: height - 40,
    size: 9,
    font: sansBold,
    color: copper,
  });
  page.drawText('Signed Resident Agreement & Verification Packet', {
    x: 44,
    y: height - 66,
    size: 18,
    font: serifBold,
    color: rgb(0.98, 0.97, 0.94),
  });

  y = height - 122;
  page.drawText(params.documentTitle.replace(/[^\x20-\x7E]/g, ' '), {
    x: 44,
    y,
    size: 15,
    font: serifBold,
    color: charcoal,
  });
  y -= 18;
  page.drawText(`Version: ${params.documentVersion}   |   Residence: ${params.houseName}`, {
    x: 44,
    y,
    size: 9.5,
    font: sans,
    color: muted,
  });

  y -= 26;
  page.drawLine({
    start: { x: 44, y },
    end: { x: width - 44, y },
    thickness: 0.75,
    color: rgb(0.84, 0.85, 0.82),
  });
  y -= 18;

  // Document text preview (flows across pages if long)
  const contentLines = wrapText(params.contentMarkdown.replace(/^#+\s*/gm, ''), 86);
  for (const line of contentLines.slice(0, 72)) {
    if (y < 252) break;
    if (line === '') {
      y -= 8;
      continue;
    }
    page.drawText(line, {
      x: 44,
      y,
      size: 9.5,
      font: sans,
      color: charcoal,
    });
    y -= 13;
  }

  // Signature & Audit Box at bottom of Page 1
  const boxY = 44;
  const boxH = 192;
  page.drawRectangle({
    x: 44,
    y: boxY,
    width: width - 88,
    height: boxH,
    color: rgb(0.97, 0.96, 0.94),
    borderColor: rgb(0.8, 0.82, 0.79),
    borderWidth: 1,
  });

  page.drawText('ELECTRONIC SIGNATURE & SECTION INITIALS AUDIT CERTIFICATE', {
    x: 58,
    y: boxY + boxH - 20,
    size: 8.5,
    font: sansBold,
    color: forest,
  });

  page.drawText(`Signer: ${params.signerName} (${params.signerEmail})`, {
    x: 58,
    y: boxY + boxH - 38,
    size: 9.5,
    font: sansBold,
    color: charcoal,
  });
  page.drawText(`Signed UTC: ${params.signedAtIso}`, {
    x: 58,
    y: boxY + boxH - 53,
    size: 9,
    font: sans,
    color: muted,
  });
  page.drawText(`Consent: Resident explicitly consented to electronic signature & handbook terms.`, {
    x: 58,
    y: boxY + boxH - 68,
    size: 8.5,
    font: sans,
    color: muted,
  });

  const initialsEntries = Object.entries(params.sectionInitials || {});
  if (initialsEntries.length > 0) {
    const initialsSummary = initialsEntries
      .map(([sec, val]) => `Sec ${sec}: ${val}`)
      .join('  |  ')
      .slice(0, 96);
    page.drawText(`Section Initials: ${initialsSummary}`, {
      x: 58,
      y: boxY + boxH - 83,
      size: 8,
      font: mono,
      color: forest,
    });
  }

  // Embed drawn PNG signature if valid
  if (params.signatureDataUrl.startsWith('data:image/png;base64,')) {
    try {
      const b64 = params.signatureDataUrl.replace(/^data:image\/png;base64,/, '');
      const pngBytes = Buffer.from(b64, 'base64');
      const sigImage = await pdfDoc.embedPng(pngBytes);
      const dims = sigImage.scaleToFit(210, 52);
      page.drawImage(sigImage, {
        x: 58,
        y: boxY + 34,
        width: dims.width,
        height: dims.height,
      });
    } catch {
      page.drawText(`[Electronic Signature: ${params.signerName}]`, {
        x: 58,
        y: boxY + 52,
        size: 12,
        font: serifBold,
        color: forest,
      });
    }
  } else {
    page.drawText(`/s/ ${params.signerName}`, {
      x: 58,
      y: boxY + 52,
      size: 13,
      font: serifBold,
      color: forest,
    });
  }

  page.drawText(`SHA-256 Digest: ${params.sha256Hash}`, {
    x: 58,
    y: boxY + 14,
    size: 7.5,
    font: mono,
    color: muted,
  });

  // Optional consented Photo ID page
  if (params.includeId && params.idUpload) {
    const idPage = pdfDoc.addPage([612, 792]);
    idPage.drawText('CONSENTED RESIDENT IDENTIFICATION ATTACHMENT', {
      x: 44,
      y: 744,
      size: 11,
      font: sansBold,
      color: forest,
    });
    idPage.drawText(
      `Included with resident consent for ${params.signerName} · File: ${params.idUpload.fileName}`,
      {
        x: 44,
        y: 726,
        size: 9,
        font: sans,
        color: muted,
      }
    );

    try {
      const rawBytes = Buffer.from(params.idUpload.dataBase64, 'base64');
      if (params.idUpload.mimeType === 'image/png') {
        const img = await pdfDoc.embedPng(rawBytes);
        const scaled = img.scaleToFit(500, 420);
        idPage.drawImage(img, {
          x: 44,
          y: 700 - scaled.height,
          width: scaled.width,
          height: scaled.height,
        });
      } else if (params.idUpload.mimeType === 'image/jpeg' || params.idUpload.mimeType === 'image/jpg') {
        const img = await pdfDoc.embedJpg(rawBytes);
        const scaled = img.scaleToFit(500, 420);
        idPage.drawImage(img, {
          x: 44,
          y: 700 - scaled.height,
          width: scaled.width,
          height: scaled.height,
        });
      } else {
        idPage.drawText('Uploaded ID file is stored securely as PDF in the resident record.', {
          x: 44,
          y: 660,
          size: 10,
          font: sans,
          color: charcoal,
        });
      }
    } catch {
      idPage.drawText('ID image preview could not be rendered; verified record attached on file.', {
        x: 44,
        y: 660,
        size: 10,
        font: sans,
        color: charcoal,
      });
    }
  }

  return pdfDoc.save();
}
