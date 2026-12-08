---
{
  "project_name": "PFAD",
  "description": "What the strongest activations of a vision neuron leave out, and how PFAD can recover recurring responses elsewhere in the distribution.",
  "title": "The PFAD Not Taken",
  "subtitle": "Characterizing Polysemanticity via Feature Affine Decomposition",
  "year": "2026",
  "authors": [
    {"name": "Kirill Bykov", "affiliations": "1,2,3"},
    {"name": "María A. Bravo", "affiliations": "1,2,3"},
    {"name": "Laura Kopf", "affiliations": "4,5"},
    {"name": "Zeynep Akata", "affiliations": "1,2,3"}
  ],
  "institutions": [
    {"mark": "1", "name": "TU Munich"},
    {"mark": "2", "name": "Helmholtz Munich"},
    {"mark": "3", "name": "Munich Center for Machine Learning"},
    {"mark": "4", "name": "BIFOLD"},
    {"mark": "5", "name": "TU Berlin"}
  ],
  "eyebrow": "NeurIPS 2026",
  "repository": "https://github.com/lapalap/pfad",
  "citation_key": "bykov2026pfad"
}
---

<figure id="projection" class="nf-wide">
  <pfad-projection></pfad-projection>
</figure>

<p class="tldr"><strong>TL;DR</strong> The images that excite a neuron most show only part of what it responds to. PFAD fits the neuron’s response across all images with a few simple experts, one per pattern, and describes each expert with example images and words. A single number, the effective decomposition rank, tells you how many distinct patterns a neuron carries.</p>

The usual way to find out what a neuron in a vision model does is to show it a large set of images and look at the handful that excite it most. That is a bit like studying the ground beneath a city by looking only at its biggest earthquakes. The big ones are hard to miss, but most of the activity underground comes as small tremors that no one feels, and those tremors can trace faults the big quakes never touch. Neurons are similar. A unit whose top images are all ambulances can also respond, a little more weakly but very reliably, to dogs. The dogs never make the top ten, so you would not think to look for them. PFAD is a way to listen to the tremors too.

## How PFAD works {#method}

For every image $x$, PFAD uses two things we already have: the neuron’s activation $\var{activation}{y(x)}$ and an embedding $\var{embedding}{z(x)}$ of the image from a separate encoder such as SigLIP2. The embedding gives us coordinates in which to describe images. PFAD approximates the neuron with a few *experts*, each a linear function of the embedding, and every image uses the expert that reconstructs its activation best:

:::equation approx How PFAD approximates the neuron
\begin{gathered}
\var{activation}{y(x)} \approx \var{direction}{w}_{k^\star(x)}^\top \var{embedding}{z(x)} + \var{offset}{b}_{k^\star(x)} \\[4pt]
\var{assignment}{k^\star(x)} = \arg\min_k \big(\var{activation}{y(x)} - \var{direction}{w}_k^\top \var{embedding}{z(x)} - \var{offset}{b}_k\big)^2
\end{gathered}
:::

Fitting alternates two steps, much as in k-means: assign every image to an expert, then refit each expert by ridge regression on its own images. The assignment also gives a small bonus to experts whose top images look like $x$, which keeps each expert visually coherent. PFAD starts with one expert and adds more until the $R^2$ on held-out images reaches a target $\var{tau}{\tau}$.

There is one twist. The assignment looks at the activation, not just at the embedding, so two images that look alike can go to different experts if the neuron treats them differently. That is what lets PFAD separate patterns that overlap in embedding space. Figure 1 runs the whole procedure on a synthetic neuron that responds to three hidden concepts.

<figure class="neuron-figure" id="method-demo">
  <pfad-method data-src="./data/synthetic"></pfad-method>
  <figcaption><strong>Figure 1.</strong> PFAD on a synthetic neuron with three hidden concepts. Hover over a point to see every expert’s estimate for it.</figcaption>
</figure>

Once the experts are fit, we name them. We average the embeddings of each expert’s top images and, when the encoder also embeds text, look up the nearest words in a large vocabulary. With an image-only encoder, the example images do the talking.

## The ambulance neuron that likes dogs {#example-dogs}

Neuron 417 in layer `mixed4d` of InceptionV1 looks like an emergency-vehicle detector. Its five strongest ImageNet images all show emergency vehicles. When we fit PFAD on all 1.28 million training images, it splits the neuron into two experts. One covers vehicles. The other, which takes 39% of the images, covers dogs. Together they explain 87% of the variance on held-out images. The words closest to the two experts are “minivan” and “Bernese mountain dog.”

In SigLIP2 space the two expert directions are 50° apart. Figure 2 places the images in the plane they span, next to the activation distributions of the neuron and its experts. The two groups overlap a lot in this plane, and the activation is what keeps them apart. The distributions show why nobody spots the dogs: the dog expert’s activations fade out around 5σ, while the top images all sit near 9σ.

<figure class="neuron-figure nf-wide" id="directions">
  <pfad-plane data-src="./data/inceptionv1_417"></pfad-plane>
  <figcaption><strong>Figure 2.</strong> Neuron <code>mixed4d:417</code>. Left: images in the plane of its two expert directions. Right: top images and expert examples over their activation distributions (dashed: all images). Click an expert to show it alone.</figcaption>
</figure>

## How many patterns? {#edr}

Counting experts is not the same as counting patterns. Two experts can cover nearly the same images, and an expert that takes 1% of the images should not count as much as one that takes half. The *effective decomposition rank* (EDR) accounts for both. It weights each expert by its share of the images and compares experts through their representative embeddings:

:::equation edr Effective decomposition rank
\begin{gathered}
\var{similarity}{S}_{kl} = \sqrt{\var{usage}{\pi_k}\,\var{usage}{\pi_l}}\;\var{representative}{e_k}^\top \var{representative}{e_l} \\[4pt]
\mathrm{EDR} = \exp\Big(-\sum_j \var{eigen}{\lambda_j} \log \var{eigen}{\lambda_j}\Big)
\end{gathered}
:::

EDR is 1 for a neuron with a single pattern and $K$ for $K$ equally common, unrelated patterns. That makes it a simple measure of how monosemantic a neuron is: the closer to 1, the more the neuron sticks to one thing. The dog and vehicle experts above have an EDR of 1.58. Figure 3 lets you try other pairs.

<figure class="neuron-figure" id="edr-demo">
  <pfad-edr></pfad-edr>
  <figcaption><strong>Figure 3.</strong> EDR for two experts. Drag the copper arrow or use the sliders. The last preset is the ambulance neuron.</figcaption>
</figure>

## A neuron with many faces {#example-faces}

Some neurons need more than two experts. Neuron 55 in layer `mixed4e` of InceptionV1 responds to old cars, arctic foxes, kittens, red pandas, and a few more things. Figure 4 shows PFAD fits of this neuron with one to ten experts. One expert explains half of the variance on held-out images (R² = 0.50). Seven explain 88%. Their EDR is only 2.18, though. Two experts share the cars and five share the furry animals, so the neuron carries roughly two broad patterns, each split into finer ones.

The second slider controls how hard PFAD works during fitting to keep rarely used experts alive. Play with both sliders, and click an expert’s name to see where its images sit.

<figure class="neuron-figure nf-wide" id="experts-fig">
  <pfad-umap3d data-src="./data/inceptionv1_55_inter50_balance" data-k="7" data-strength="5"></pfad-umap3d>
  <figcaption><strong>Figure 4.</strong> PFAD fits of InceptionV1 neuron <code>mixed4e:55</code>. Training images sit on a map of their embeddings, raised to their activation and colored by expert; the histogram below splits the activation distribution by expert.</figcaption>
</figure>

## Conclusion {#conclusion}

The strongest images of a neuron are a small and biased sample of what it does. PFAD looks at the whole range of activations, splits the response into a few experts with example images and words, and sums up the result with EDR. The experts depend on the image encoder and on a few fitting choices, so read them as hypotheses to check against the images, not as final labels. For the details, the evaluation on synthetic and real neurons, and many more examples, read <a class="paper-link">the full paper on arXiv</a>.

## Notes

:::variable activation Activation y(x)
The neuron’s response to image x, in standard deviations over the training images.
:::

:::variable embedding Embedding z(x)
The image in the space of a fixed encoder (SigLIP2 here).
:::

:::variable direction Expert direction w
The direction in embedding space along which expert k’s estimate grows.
:::

:::variable offset Offset b
Expert k’s baseline estimate.
:::

:::variable assignment Assigned expert k*(x)
The expert whose estimate comes closest to the activation of x.
:::

:::variable tau Target fit τ
PFAD stops adding experts once the held-out R² reaches it.
:::

:::variable similarity Similarity S
How alike two experts are, weighted by how many images each takes.
:::

:::variable usage Usage π
The share of images assigned to expert k.
:::

:::variable representative Representative e
The normalized mean embedding of expert k’s top images.
:::

:::variable eigen Eigenvalues λ
The eigenvalues of S, which sum to one.
:::
