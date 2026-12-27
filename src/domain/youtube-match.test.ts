import { describe, expect, it } from 'vitest';
import { pickBestCandidate, type Candidate } from '@/src/domain/youtube-match';

const track = { title: 'Never Gonna Give You Up', artists: 'Rick Astley', durationMs: 213560 };
const official: Candidate = { id: 'official', title: 'Rick Astley - Never Gonna Give You Up (Official Video)', channel: 'Rick Astley', durationSec: 214, verified: true };
const live: Candidate = { id: 'live', title: 'Rick Astley - Never Gonna Give You Up (Live 2016)', channel: 'Fan', durationSec: 307 };
const cover: Candidate = { id: 'cover', title: 'Never Gonna Give You Up - Rick Astley (cover)', channel: 'Band', durationSec: 214 };
const topic: Candidate = { id: 'topic', title: 'Never Gonna Give You Up', channel: 'Rick Astley - Topic', durationSec: 214 };

describe('pickBestCandidate', () => {
  it('ignora ao vivo e cover mesmo em primeiro lugar', () => {
    expect(pickBestCandidate(track, [live, cover, official])?.id).toBe('official');
  });

  it('prefere o canal Topic (áudio oficial)', () => {
    expect(pickBestCandidate(track, [official, topic])?.id).toBe('topic');
  });

  it('retorna null quando nada serve', () => {
    expect(pickBestCandidate(track, [live, cover, { id: 'x', title: 'Outra coisa', durationSec: 214 }])).toBeNull();
  });

  it('aceita remix quando a faixa é o remix', () => {
    const remix = { title: 'Glue - ARTBAT Remix', artists: 'Bicep, ARTBAT', durationMs: 400000 };
    const picked = pickBestCandidate(remix, [
      { id: 'orig', title: 'Bicep - Glue', durationSec: 270 },
      { id: 'rmx', title: 'Bicep - Glue (ARTBAT Remix)', durationSec: 401 },
    ]);
    expect(picked?.id).toBe('rmx');
  });

  it('não confunde "Alive" com "live" e funciona sem duração', () => {
    expect(
      pickBestCandidate({ title: 'Alive', artists: 'Sia' }, [{ id: 'a', title: 'Sia - Alive', channel: 'Sia' }])?.id,
    ).toBe('a');
  });
});
