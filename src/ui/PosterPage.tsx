import { useEffect, useState } from 'react';
import { jpegPdf } from './pdf';
import { cardNote } from './styles';

/**
 * A page drawn on a canvas, shown, and handed over as a PDF. What is on screen
 * is the page itself, so what is saved is what was seen.
 *
 * `draw` must keep its identity while the page has not changed.
 */
export function PosterPage({ draw, name, alt }: {
  draw: (page: HTMLCanvasElement) => Promise<void>;
  /** the file's, without the extension */
  name: string;
  alt: string;
}) {
  /** The page as a picture, for the screen: a picture can also be held down
   *  and saved, which a canvas on an iPhone cannot. */
  const [shot, setShot] = useState('');
  useEffect(() => () => { if (shot) URL.revokeObjectURL(shot); }, [shot]);
  /* Made as soon as the page is drawn, not on the tap: an iPhone only opens
     its share sheet straight from a tap, and drawing first loses it. */
  const [file, setFile] = useState<File | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    setFile(null);
    setFailed(false);
    const page = document.createElement('canvas');
    void draw(page)
      .then(() => new Promise<Blob | null>(ok => page.toBlob(ok, 'image/jpeg', 0.92)))
      .then(async blob => {
        if (!blob) throw new Error('jpeg');
        const jpeg = new Uint8Array(await blob.arrayBuffer());
        // An older page still loading its pictures must not land on a newer.
        if (!live) return;
        setShot(URL.createObjectURL(blob));
        setFile(new File([jpegPdf(jpeg, page.width, page.height, 675)], name + '.pdf',
          { type: 'application/pdf' }));
      })
      .catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [draw, name]);

  const download = () => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    const a = document.createElement('a');
    a.href = url;
    a.download = file.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 60000);
  };
  /* An app on an iPhone's home screen has nowhere to download to: there the
     share sheet is the way, with "Save to Files" in it. */
  const canShare = !!file && !!navigator.canShare?.({ files: [file] });
  const homeScreen = !!(navigator as { standalone?: boolean }).standalone;
  const share = async () => {
    if (!file) return;
    try {
      await navigator.share({ files: [file] });
    } catch (e) {
      // Closing the sheet is an answer, not a failure.
      if ((e as Error).name !== 'AbortError') download();
    }
  };

  return (
    <div className="fw">
      <div className="fw-acts">
        <button type="button" className="btn btn-primary" disabled={!file}
          onClick={() => (homeScreen && canShare ? void share() : download())}>
          {failed ? 'Could not make the PDF' : file ? 'Download PDF' : 'Making the PDF…'}
        </button>
        {canShare ? (
          <button type="button" className="btn btn-secondary" onClick={() => void share()}>Share</button>
        ) : null}
      </div>
      {homeScreen && canShare ? <div style={cardNote}>To keep it on your iPhone, pick “Save to Files”.</div> : null}
      {shot ? (
        <img className="fw-page" src={shot}
          alt={alt} />
      ) : null}
    </div>
  );
}
