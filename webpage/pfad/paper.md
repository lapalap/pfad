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

## How many distinct patterns? {#rank}

Four fitted experts might devote most of their capacity to similar images. Another possibility is that one expert accounts for very few observations. The *effective decomposition rank* (EDR) weights each expert by its share of assigned images and accounts for similarities among their representative embeddings.

:::equation edr Effective decomposition rank, from the normalized eigenvalues λ of the usage-weighted similarity matrix S
\begin{gathered}
\mathrm{EDR} = \exp\Big(-\sum_j \lambda_j \log \lambda_j\Big), \\
S_{kl} = \sqrt{\var{usage}{\pi_k}\,\pi_l}\;\var{representative}{e_k^\top} e_l
\end{gathered}
:::

Two equally common experts with orthogonal representatives have an EDR of two. If the representatives point in the same direction, their EDR is one. A rare expert adds little, whatever its direction. Figure 5 shows these cases for two experts. The dog and vehicle experts in Figure 2 have an EDR of 1.58.

<figure class="neuron-figure" id="edr-demo">
  <pfad-edr></pfad-edr>
  <figcaption><strong>Figure 5.</strong> The EDR of two experts. Left: their representative directions, with arrow thickness showing each expert’s share of images. Middle: the matrix <em>S</em>, with the shares on the diagonal and their geometric mean times the cosine off it. Right: the eigenvalues of <em>S</em>, which sum to one; the EDR is the exponential of their entropy. Drag the copper arrow or use the sliders. The last preset uses the shares and the cosine between the representatives of the dog and vehicle experts from Figures 2 and 4.</figcaption>
</figure>

In a ResNet18 neuron, we found four experts and an EDR of 1.88. Three had exemplars showing water towers, chickadees, and bicycles, respectively. The fourth covered mostly weaker activations and had no clear text label. Figure 6 shows where they sit.

<figure class="neuron-figure" id="resnet-experts">
  <pfad-umap3d data-src="./data/resnet18_203" data-names="Water towers;Chickadees;Bicycles;Fourth expert"></pfad-umap3d>
  <figcaption><strong>Figure 6.</strong> The four experts of ResNet18 neuron <code>avgpool:203</code>. The floor is a UMAP map of SigLIP2 embeddings, with 9,000 of the 50,000 images in grey. Images with activation above 1.5σ rise to their activation and take their expert’s colour (a random 7,000 of about 12,000, plus the 300 strongest). Drag to turn the view, and choose an expert to show it alone. Below are the five highest activations and, for each expert, ten assigned images ordered by activation: five with high fitted responses and five lower down. Lower in the distribution, the water-tower expert takes in other objects and the chickadee expert other birds.</figcaption>
</figure>

## Can we recover a known component? {#findings}

For a real neuron, we rarely know in advance which patterns we should find. We constructed synthetic responses from three known components and scaled one component so it could determine the response for many images while remaining absent from the 100 strongest training examples. This component accounted for 33.5% of held-out images for targets constructed from ResNet18 class scores and 27.1% for targets based on WordNet class similarity.

| Target | PFAD | *k*-means | Gaussian mixture |
| --- | ---: | ---: | ---: |
| ResNet18 | **63.3%** | 37.2% | 39.8% |
| WordNet | **43.4%** | 4.4% | 4.7% |

*Table 1: Recall of the hidden component on held-out images.*

All methods received the correct number of components. The clustering baselines learned their groups from the 25 strongest training images and assigned test images using their embeddings. PFAD used the full training sample and could consult each test image’s observed response when assigning it. Even on the ResNet18 targets, PFAD missed more than a third of the hidden component.

In another synthetic experiment, we varied the number of source components from one to five. Mean EDR rose with that number at the tested validation fidelity thresholds of 0.6 and above. On 200 real neurons, we asked whether expert exemplars also looked more alike to a second encoder. Using InceptionV3 to evaluate fits made in SigLIP2, we found gains in embedding similarity, Mono, and Clarity. Win Rate was inconclusive, and the MS score decreased slightly.

We also tested the text labels. In the CoSy evaluation, a text-to-image model generates images from a label. We measure whether those images activate the original neuron more strongly than natural control images. Using the best-scoring label for each neuron, PFAD came within 0.005 of the best area under the ROC curve in four of five model and dataset settings. This comparison asks whether a neuron has at least one good description. Its other labels can fare worse.

## What the rank measures {#limits}

The coordinates matter. On the same 200 neurons, mean EDR was 1.32 with SigLIP2 and 2.53 with DINOv2. Both fits reconstructed held-out responses with an $R^2$ near 0.72. Comparisons across neurons therefore call for a common dataset, reference encoder, routing rule, and model-selection procedure.

A single affine expert can represent a sum of several linear concepts. Conversely, a nonlinear response to one concept may take several experts to approximate. For the neuron we started with, the most informative result is the set of dog images itself. It identifies inputs on which the emergency-vehicle description breaks down and gives us somewhere specific to investigate why.

## Adding experts one at a time {#explore}

Figure 7 follows the ResNet18 neuron from Figure 6 as the fit grows from one expert to four. With one expert, a single affine estimate covers every image, and the held-out R² is 0.36. Each added expert claims a region of the map where the neuron’s response differs from that of its neighbours, and the R² rises to 0.77 with four experts.

<figure class="neuron-figure" id="experts-demo">
  <pfad-kdemo data-src="./data/resnet18_203_k"></pfad-kdemo>
  <figcaption><strong>Figure 7.</strong> One PFAD fit per number of experts for ResNet18 neuron <code>avgpool:203</code>. This is a refit on 40,000 of the 50,000 images, scored on the other 10,000, so its experts need not match those of Figure 6. The map is the UMAP of SigLIP2 embeddings. Coloured points are images with activation above 1σ (a random 8,000 plus the 300 strongest), sized by activation and coloured by assigned expert; paler points were assigned less decisively. Grey points are 6,000 weaker images. Colours follow the four-expert fit, so an expert keeps its colour when others are added. Move the slider to change the number of experts, and hover over a point to see its image. Below, each expert’s six assigned images with the highest fitted responses.</figcaption>
</figure>

## Conclusion {#conclusion}

The top of a neuron’s activation distribution is a small, biased sample of what the neuron does. PFAD describes the whole distribution instead: it splits the response into affine experts, each tied to exemplar images and, where possible, to words, and it summarizes their number and overlap with the effective decomposition rank. On synthetic neurons, this recovers hidden components that clusterings of the top examples miss. On real neurons, it gives exemplars that look more alike on most measures and labels that match the best CoSy scores in most settings. The experts depend on the reference encoder and on the fitting choices, so they are best read as hypotheses about a neuron, to be checked on the images they point to.

## Notes

:::variable embedding Reference embedding
The vector supplied by the reference image encoder. Its coordinates are fixed while each expert fits its own weights and offset.
:::

:::variable usage Expert usage
The share of assigned images that go to expert *k*. The shares sum to one.
:::

:::variable representative Representative embedding
The unit-length average embedding of the images with the highest fitted responses within expert *k*.
:::
