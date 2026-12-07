# PFAD

The research webpage for *The PFAD Not Taken* is in [webpage/pfad](webpage/pfad/). It is a static site with local fonts, images, and scripts. Its layout and typography adapt [Classic Preprint](https://github.com/lapalap/classic_preprint).

From the repository root, preview it with:

```sh
python3 -m http.server 8765 --bind 127.0.0.1 --directory webpage
```

Open [the local page](http://127.0.0.1:8765/pfad/). To publish at `kirill-bykov.com/pfad/`, copy the contents of `webpage/pfad/` to that path on the static host.

The working manuscript belongs in the ignored root-level `paper/` directory.
