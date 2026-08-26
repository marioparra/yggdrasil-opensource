import { useState } from 'react';
import { Silhouette } from './icons.jsx';

// Portrait frame. Most people in an old family file have no photo, so the
// fallback silhouette (tinted by sex) matters as much as the image path.
// It also catches images that fail to load.
export default function Avatar({ person, src, size = 'sm', frame = false }) {
  const [broken, setBroken] = useState(false);
  const sexClass = person?.sex === 'M' ? 'male' : person?.sex === 'F' ? 'female' : '';
  const showImg = src && !broken;
  return (
    <div className={`avatar sz-${size} ${sexClass} ${frame ? 'avatar-frame' : ''}`}>
      {showImg ? (
        <img src={src} alt={person?.name || ''} loading="lazy" onError={() => setBroken(true)} />
      ) : (
        <Silhouette className="sil" />
      )}
    </div>
  );
}
