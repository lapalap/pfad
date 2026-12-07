# PFAD

The research webpage for *The PFAD Not Taken* is in [webpage/pfad](webpage/pfad/). It is a static site with local fonts, images, and scripts. The reader comes from [Classic Preprint’s web directory at 18eadf4](https://github.com/lapalap/classic_preprint/tree/18eadf46faa4e9326484a6455b61a13c7913ea14/web). Edit [paper.md](webpage/pfad/paper.md) for the article, metadata, affiliations, and citation. The reader styling and interactive figure are in [pfad.css](webpage/pfad/pfad.css) and [figure.js](webpage/pfad/figure.js).

From the repository root, preview it with:

```sh
python3 -m http.server 8765 --bind 127.0.0.1 --directory webpage
```

Open [the local page](http://127.0.0.1:8765/pfad/). To publish at `kirill-bykov.com/pfad/`, copy the contents of `webpage/pfad/` to that path on the static host.

The working manuscript belongs in the ignored root-level `paper/` directory.
