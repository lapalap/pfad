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

<figure id="projection">
  <pfad-projection></pfad-projection>
  <figcaption><strong>Figure 1.</strong> An illustration. Each point is an image placed by its embedding, and together they look unstructured. Lit from the right direction, one group of images casts a recognizable shadow and takes the light’s colour, the way each PFAD expert picks out one pattern. Grey points fit neither. In PFAD the space has hundreds of dimensions, and each expert is an affine estimate of the activation rather than a shadow. Drag to turn the scene.</figcaption>
</figure>

<p class="tldr"><strong>TL;DR</strong> The images that most strongly activate a neuron can hide what it responds to farther down. PFAD fits the neuron’s activation across all images as a mixture of affine experts over image embeddings. Each expert picks out one recurring pattern, described by exemplar images and, when the encoder has a text side, by nearby words. An effective decomposition rank counts how many distinct patterns the experts capture.</p>

## What the strongest images leave out {#examples}

The five ImageNet images that most strongly activate neuron `mixed4d:417` in InceptionV1 all show emergency vehicles. From this lineup, “emergency vehicle” seems a reasonable description. Yet many dog images also activate this neuron. Their responses tend to fall below those of the vehicles, so they are easy to miss at the top of the list.

<figure class="specimens">
  <div><span>Highest activations</span><img src="./images/top.webp" width="850" height="170" loading="lazy" alt="Five emergency vehicles, including ambulances and police vehicles."></div>
  <div><span>Dog expert</span><img src="./images/dogs.webp" width="850" height="170" loading="lazy" alt="Five dogs among the representative images assigned to the dog expert."></div>
  <div><span>Vehicle expert</span><img src="./images/vehicles.webp" width="850" height="170" loading="lazy" alt="A taxi, a truck, two vans, and an ambulance represent the vehicle expert."></div>
  <figcaption><strong>Figure 2.</strong> The top row shows the five largest measured activations. The other rows show images ranked by fitted response within each of two experts. The dog expert accounts for 39% of the assigned images and the vehicle expert for 61%.</figcaption>
</figure>

Looking farther down the ranked list might turn up individual dogs. We want to know whether the neuron responds to them in a consistent way. We call a neuron <em>polysemantic</em> when it responds to several apparently unrelated patterns. PFAD looks for those patterns by fitting the neuron’s response across the full sample, including images far below the peak.

## Fitting the response across images {#method}

For each image, we record the neuron’s activation and a vector from a separate image encoder. The vector supplies coordinates in which to describe the image. An *expert* estimates the standardized activation from a weighted sum of those coordinates plus an offset.

:::equation readout An affine estimate of the response to image x
\hat{y}_k(x) = w_k^\top \var{embedding}{z(x)} + b_k
:::

The fit proceeds in a few steps.

1. Fit one expert to all training images.
2. Add an expert. Assign each image to a single expert, based on the error in reconstructing its measured activation, its alignment with the experts’ visual prototypes, and how often the experts have been used.
3. Refit each expert on its assigned images by ridge regression, and repeat the assignment and refit until they settle.
4. Stop when the reconstruction score on held-out data reaches a target, or when adding experts no longer improves it. Otherwise return to step 2.

Figure 3 runs these steps on a synthetic neuron. Its inputs belong to three hidden concepts, and the neuron responds to each along its own direction in a 16-dimensional embedding. The concepts overlap in that space, so the fit cannot separate them by position alone.

<figure class="neuron-figure" id="method-demo">
  <pfad-method data-src="./data/synthetic"></pfad-method>
  <figcaption><strong>Figure 3.</strong> PFAD on a synthetic neuron with three hidden concepts, shown here as 1,100 of its 6,000 inputs. Left: the inputs in the plane spanned by two of the concepts’ response directions, coloured by the expert they are assigned to; arrows show where each expert’s estimate grows. Right: each input’s measured activation against the estimate of its assigned expert. One expert fits poorly. A second separates the strongest concept. Only with three experts does the held-out R² pass the target τ = 0.9, and each expert then covers one concept. Choose a number of experts, or hover over a point to see every expert’s estimate for it.</figcaption>
</figure>

Because the assignment uses each image’s measured activation, two images with similar embeddings can go to different experts when the neuron responds to them differently. Figure 4 returns to the real neuron from Figure 2 and shows its two experts in the plane of their directions.

<figure class="neuron-figure" id="directions">
  <pfad-plane data-src="./data/inceptionv1_417"></pfad-plane>
  <figcaption><strong>Figure 4.</strong> The two experts from Figure 2 in SigLIP2 space. Each point is an image with nonzero activation (a random 7,000 plus the 200 strongest), projected exactly onto the plane spanned by the two expert directions. The average inactive image sits at the origin. Arrows mark the directions, which are 50° apart. Dashed lines join points that an expert predicts at 2, 4, or 6σ, in standard deviations of the activation. Colour shows the assigned expert, and paler points were assigned less decisively. Example images of each expert are linked to their points and labelled with their activation. The groups overlap in this plane; routing separates them mainly by how well each expert reconstructs the measured activation. Raise the threshold to keep only stronger activations, or choose an expert to show it alone.</figcaption>
</figure>

Only then do we look for words. We average the embeddings of the images with the highest fitted responses within each expert. When image and text embeddings share a space, we can retrieve vocabulary terms near that average. For the neuron in Figures 2 and 4, the closest terms are “Bernese mountain dog” and “minivan.” An image-only encoder still gives us the exemplars.

## How many experts? {#experts}

How many experts a neuron needs is part of what PFAD reports, and the answer depends on how images are assigned to experts. Figures 5 and 6 show InceptionV1 neuron `mixed4e:55`, which responds to cars as well as to foxes, cats, and small dogs, fitted with one to ten experts on all 1.28 million ImageNet training images under two assignment settings. With one expert, a single affine estimate covers every image, and the R² on the ImageNet validation images is 0.50.

In Figure 5, each image is pulled strongly toward the prototype of its own expert (intra-expert weight 100). Images are then grouped mostly by appearance: the experts are visually coherent, with taxis, limousines, pool tables, birds, and kittens, but the R² levels off near 0.65.

<figure class="neuron-figure" id="experts-intra">
  <pfad-umap3d data-src="./data/inceptionv1_55_intra100" data-k="4"></pfad-umap3d>
  <figcaption><strong>Figure 5.</strong> PFAD fits of InceptionV1 neuron <code>mixed4e:55</code> with one to ten experts and a strong pull toward each expert’s own prototype (intra-expert weight 100), fitted on 1.28 million ImageNet training images and scored on the 50,000 validation images. Expert names come from a vision-language model (Qwen3-VL-8B) shown the nine images with the highest fitted response for each expert. The floor is a UMAP map of SigLIP2 embeddings for about 51,000 training images, 9,000 of them shown in grey. Images more than 1.5 standard deviations above the mean activation rise to their activation and take their expert’s colour; paler points were assigned less decisively. An expert keeps its colour as others are added. Move the slider to change the number of experts, drag to turn the view, hover over a point to see its image, and click an expert’s name to show it alone. Below are the five highest activations and, for each expert, the five images with the highest fitted response.</figcaption>
</figure>

In Figure 6, there is no pull toward an expert’s own prototype; instead, images that resemble the prototypes of other experts are penalized (inter-expert weight 50). The assignment then follows reconstruction more closely. The R² reaches 0.75 with four experts and 0.91 with ten, but some experts mix patterns, such as cats with classic cars. With the weight used in the paper (5), the same neuron reaches 0.90 with three experts.

<figure class="neuron-figure" id="experts-inter">
  <pfad-umap3d data-src="./data/inceptionv1_55_inter50" data-k="4"></pfad-umap3d>
  <figcaption><strong>Figure 6.</strong> As Figure 5, but without the pull toward an expert’s own prototype and with a penalty on images that resemble the prototypes of other experts (inter-expert weight 50). Expert colours are matched across numbers of experts within each figure, not between the two figures.</figcaption>
</figure>

## Conclusion {#conclusion}

The top of a neuron’s activation distribution is a small, biased sample of what the neuron does. PFAD describes the whole distribution instead: it splits the response into affine experts, each tied to exemplar images and, where possible, to words. For the InceptionV1 neuron above, this shows that a unit described by emergency vehicles also responds consistently to dogs. The experts depend on the reference encoder and on the fitting choices, so they are best read as hypotheses about a neuron, to be checked on the images they point to. The paper adds an effective decomposition rank that summarizes how many distinct patterns the experts capture, and evaluates PFAD on synthetic and real neurons.

## Notes

:::variable embedding Reference embedding
The vector supplied by the reference image encoder. Its coordinates are fixed while each expert fits its own weights and offset.
:::
