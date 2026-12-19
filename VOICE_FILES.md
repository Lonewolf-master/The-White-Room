# STRATAGEM character voices

Put one clean reference recording per character in the `voices/` folder next to `server.js`.
**Only use audio you own or are licensed to use** (your own recordings, a voice actor who agreed, or licensed/CC audio). Do not rip clips from the anime or from actors without permission.

## Naming (exact)
`voices/<characterId>.mp3` — lowercase id, no spaces. `.wav`, `.ogg` and `.m4a` also work.
Optional: `voices/<characterId>.txt` containing the exact words spoken in the sample (improves cloning quality).

Recording tips: 10–30 s, one speaker, no music or noise, natural speaking tone.

| Character | Sample file | Optional transcript |
|---|---|---|
| Kiyotaka Ayanokoji | `voices/ayanokoji.mp3` | `voices/ayanokoji.txt` |
| Suzune Horikita | `voices/suzune.mp3` | `voices/suzune.txt` |
| Kei Karuizawa | `voices/kei.mp3` | `voices/kei.txt` |
| Kikyo Kushida | `voices/kikyo.mp3` | `voices/kikyo.txt` |
| Yosuke Hirata | `voices/hirata.mp3` | `voices/hirata.txt` |
| Rokusuke Koenji | `voices/koenji.mp3` | `voices/koenji.txt` |
| Ken Sudou | `voices/sudou.mp3` | `voices/sudou.txt` |
| Kanji Ike | `voices/ike.mp3` | `voices/ike.txt` |
| Airi Sakura | `voices/airi.mp3` | `voices/airi.txt` |
| Haruka Hasebe | `voices/haruka.mp3` | `voices/haruka.txt` |
| Teruhiko Yukimura | `voices/yukimura.mp3` | `voices/yukimura.txt` |
| Akito Miyake | `voices/miyake.mp3` | `voices/miyake.txt` |
| Maya Sato | `voices/maya.mp3` | `voices/maya.txt` |
| Chiaki Matsushita | `voices/chiaki.mp3` | `voices/chiaki.txt` |
| Satsuki Shinohara | `voices/shinohara.mp3` | `voices/shinohara.txt` |
| Arisu Sakayanagi | `voices/arisu.mp3` | `voices/arisu.txt` |
| Kouhei Katsuragi | `voices/katsuragi.mp3` | `voices/katsuragi.txt` |
| Honami Ichinose | `voices/honami.mp3` | `voices/honami.txt` |
| Ryuji Kanzaki | `voices/kanzaki.mp3` | `voices/kanzaki.txt` |
| Kakeru Ryuen | `voices/ryuen.mp3` | `voices/ryuen.txt` |
| Mio Ibuki | `voices/ibuki.mp3` | `voices/ibuki.txt` |
| Hiyori Shiina | `voices/hiyori.mp3` | `voices/hiyori.txt` |
| Daichi Ishizaki | `voices/ishizaki.mp3` | `voices/ishizaki.txt` |
| Tsubasa Nanase | `voices/nanase.mp3` | `voices/nanase.txt` |
| Kazuomi Hosen | `voices/hosen.mp3` | `voices/hosen.txt` |
| Sakurako Tsubaki | `voices/tsubaki.mp3` | `voices/tsubaki.txt` |
| Riku Utomiya | `voices/utomiya.mp3` | `voices/utomiya.txt` |
| Takuya Yagami | `voices/yagami.mp3` | `voices/yagami.txt` |
| Ichika Amasawa | `voices/amasawa.mp3` | `voices/amasawa.txt` |
| Miyabi Nagumo | `voices/nagumo.mp3` | `voices/nagumo.txt` |
| Nazuna Asahina | `voices/asahina.mp3` | `voices/asahina.txt` |
| Ikuto Kiriyama | `voices/kiriyama.mp3` | `voices/kiriyama.txt` |
| Manabu Horikita | `voices/manabu.mp3` | `voices/manabu.txt` |
| Albert Yamada | `voices/albert.mp3` | `voices/albert.txt` |

Drop a file in, restart `node server.js` (or just refresh the page — the status is re-checked every ~2 minutes) and that character is voiced by the server. Characters without a file use the browser voice automatically.

## Enabling the engine
An MP3 alone does not clone anything; the server needs a voice engine (for example a local XTTS / F5-TTS / OpenVoice service). Set ONE option before `node server.js`:

- HTTP engine: `VOICE_ENGINE=http VOICE_ENGINE_URL=http://127.0.0.1:8020/tts`
  The server POSTs JSON `{characterId, text, emotion, language, referenceAudioBase64, referenceFormat, referenceText}` and expects an `audio/*` response.
- Command engine: `VOICE_ENGINE=command VOICE_COMMAND=/path/to/tts VOICE_ARGS='["--ref","{ref}","--text","{text}","--out","{out}"]'`
  Placeholders: `{ref} {text} {out} {emotion} {id}`; the command must write the `{out}` file.
- Samples only (no cloning, plays your recording as is): `VOICE_ENGINE=samples`

Generated clips are cached in `data/voice-cache`.

## API
- `GET /api/voice/status` → `{ok, engine, ready, characters:{id:true}, count}`
- `POST /api/voice/speak` `{characterId, text, emotion}` → audio bytes, or 404/502 (the page then falls back to the browser voice)
