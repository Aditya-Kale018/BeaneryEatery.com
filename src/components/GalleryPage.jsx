import { useState, useEffect } from 'react';
import DriftWall from './DriftWall';
import './GalleryPage.css';

const UPLOADED_IMAGES = [
  '/assets/aistudio/TAG_LENSSHIMMMER-2-3_36c97b2f.jpg',
  '/assets/aistudio/TAG_LENSSHIMMMER-08646_133c507d.jpg',
  '/assets/aistudio/TAG_LENSSHIMMMER-2-9_129197ba.jpg',
  '/assets/aistudio/TAG_LENSSHIMMMER-08637_fd72bcb2.jpg',
  '/assets/aistudio/TAG_LENSSHIMMMER-08549_6ece3bda.jpg',
  '/assets/aistudio/TAG_LENSSHIMMMER-08491_886d7af4.jpg',
  '/assets/aistudio/TAG_LENSSHIMMMER-08543_415ec2d1.jpg',
  '/assets/aistudio/TAG_LENSSHIMMMER-2-8_2d2c54de.jpg',
  '/assets/aistudio/TAG_LENSSHIMMMER-08188_44c8c315.jpg',
  '/assets/aistudio/TAG_LENSSHIMMMER-08167_2af8ca21.jpg',
  '/assets/aistudio/TAG_LENSSHIMMMER-08225_4e1d7aa3.jpg',
  '/assets/aistudio/TAG_LENSSHIMMMER-08004_7a724e0e.jpg',
  '/assets/aistudio/TAG_LENSSHIMMMER-08143_59a5f2a1.jpg',
  '/assets/aistudio/WhatsApp_Image_2026-12-03_at_20.33.32_335fdc73.jpeg',
  '/assets/aistudio/WhatsApp_Image_2026-12-03_at_20.35.35_4f5a9d78.jpeg',
  '/assets/aistudio/WhatsApp_Image_2026-12-03_at_20.35.45_bd7cd7ee.jpeg',
  '/assets/aistudio/WhatsApp_Image_2026-12-03_at_20.36.19_b78c4788.jpeg',
  '/assets/aistudio/WhatsApp_Image_2026-12-03_at_20.32.16_160cd13f.jpeg',
  '/assets/aistudio/WhatsApp_Image_2026-12-03_at_20.32.05_1d39dfe8.jpeg',
  '/assets/aistudio/WhatsApp_Image_2026-12-03_at_20.31.58_664e06d9.jpeg',
];

const ITEMS = UPLOADED_IMAGES.map((image, index) => ({
  image,
  title: `Beanery Moment ${index + 1}`
}));

export default function GalleryPage() {
  const [selectedIndex, setSelectedIndex] = useState(null);

  const selectedItem = selectedIndex !== null ? ITEMS[selectedIndex] : null;

  useEffect(() => {
    if (selectedIndex !== null) {
      document.body.classList.add('gallery-viewer-open');
    } else {
      document.body.classList.remove('gallery-viewer-open');
    }
    return () => {
      document.body.classList.remove('gallery-viewer-open');
    };
  }, [selectedIndex]);

  const handlePrev = (e) => {
    e.stopPropagation();
    setSelectedIndex((prev) => (prev > 0 ? prev - 1 : ITEMS.length - 1));
  };

  const handleNext = (e) => {
    e.stopPropagation();
    setSelectedIndex((prev) => (prev < ITEMS.length - 1 ? prev + 1 : 0));
  };

  return (
    <main className="gallery-page" style={{ width: '100vw', height: '100vh', overflow: 'hidden', background: '#241a16' }}>
      <DriftWall
        items={ITEMS}
        columns={4}
        tileWidth={260}
        tileHeight={180}
        gap={14}
        tilt={14}
        turn={-10}
        perspective={1500}
        depth={110}
        speed={38}
        direction="up"
        variance={0.3}
        parallax={0.5}
        lift={72}
        fade={0.5}
        dim={0.65}
        overlayColor="#241a16"
        radius={14}
        onItemClick={(item) => {
          const idx = ITEMS.findIndex(i => i.image === item.image);
          if (idx !== -1) setSelectedIndex(idx);
        }}
      />

      {selectedItem && (
        <div className="gallery-viewer" onClick={() => setSelectedIndex(null)}>
          <button
            className="gallery-viewer__close"
            type="button"
            onClick={() => setSelectedIndex(null)}
            aria-label="Close viewer"
          >
            &times;
          </button>
          <button
            className="gallery-viewer__arrow gallery-viewer__arrow--prev"
            type="button"
            onClick={handlePrev}
            aria-label="Previous photo"
          >
            &#8249;
          </button>
          <figure onClick={(e) => e.stopPropagation()}>
            <img src={selectedItem.image} alt={selectedItem.title} />
            <figcaption>{selectedItem.title} ({selectedIndex + 1} / {ITEMS.length})</figcaption>
          </figure>
          <button
            className="gallery-viewer__arrow gallery-viewer__arrow--next"
            type="button"
            onClick={handleNext}
            aria-label="Next photo"
          >
            &#8250;
          </button>
        </div>
      )}
    </main>
  );
}
