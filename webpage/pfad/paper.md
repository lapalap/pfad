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
    {"mark": "1", "name": "Technical University of Munich"},
    {"mark": "2", "name": "Helmholtz Munich"},
    {"mark": "3", "name": "Munich Center for Machine Learning"},
    {"mark": "4", "name": "BIFOLD"},
    {"mark": "5", "name": "Technical University of Berlin"}
  ],
  "keywords": ["polysemanticity", "mechanistic interpretability", "vision models"],
  "repository": "https://github.com/lapalap/pfad",
  "citation_key": "bykov2026pfad"
}
---

<figure id="projection">
  <pfad-projection></pfad-projection>
  <figcaption><strong>Figure 1.</strong> Two shadows of one object, after the cover of <em>Gödel, Escher, Bach</em>. The projections illustrate two response patterns of InceptionV1 neuron <code>mixed4d:417</code>. The points and light paths are schematic.</figcaption>
</figure>

## Abstract

A vision neuron can respond to several apparently unrelated patterns. Inspecting its strongest activations can give a good account of one pattern while missing another that occurs frequently at moderate activations. PFAD fits a collection of affine models to a neuron’s responses across a sampled dataset. Each model describes a subset of images. We examine representative images from each subset and measure how much the subsets differ. In controlled experiments, PFAD partially recovers a known component that never appears among the top 100 training examples. On real neurons, several of the resulting groups remain more visually coherent when evaluated with a separate image encoder.

## 1 What the strongest images leave out {#examples}

The five ImageNet images that most strongly activate neuron `mixed4d:417` in InceptionV1 all show emergency vehicles. From this lineup, “emergency vehicle” seems a reasonable description. Yet many dog images also activate this neuron. Their responses tend to fall below those of the vehicles, so they are easy to miss at the top of the list.

<figure class="specimens">
  <div><span>Highest activations</span><img src="./images/top.webp" width="850" height="170" loading="lazy" alt="Five emergency vehicles, including ambulances and police vehicles."></div>
  <div><span>Dog expert</span><img src="./images/dogs.webp" width="850" height="170" loading="lazy" alt="Five dogs among the representative images assigned to the dog expert."></div>
  <div><span>Vehicle expert</span><img src="./images/vehicles.webp" width="850" height="170" loading="lazy" alt="A taxi, a truck, two vans, and an ambulance represent the vehicle expert."></div>
  <figcaption><strong>Figure 2.</strong> The top row shows the five largest measured activations. The other rows show images ranked by fitted response within each of two experts. The dog expert accounts for 39% of the assigned images and the vehicle expert for 61%.</figcaption>
</figure>

Looking farther down the ranked list might turn up individual dogs. We want to know whether the neuron responds to them in a consistent way. For that, we need a description of how the activation varies across images.

## 2 Fitting the response across images {#method}

For each image, we record the neuron’s activation and a vector from a separate image encoder. The vector supplies coordinates in which to describe the image. An *expert* estimates the standardized activation from a weighted sum of those coordinates plus an offset.

:::equation readout An affine estimate of the response to image x
\hat{y}_k(x) = w_k^\top \var{embedding}{z(x)} + b_k
:::

We begin by fitting one expert to all training images. When we fit several, each image goes to a single expert. The assignment depends on the error in reconstructing its measured activation, its alignment with the experts’ visual prototypes, and how often the experts have been used. We refit each expert on its assigned images by ridge regression and repeat. We try increasing numbers of experts until the fit reaches a target reconstruction score on held-out data or improvements stall.

Only then do we look for words. We average the embeddings of the images with the highest fitted responses within each expert. When image and text embeddings share a space, we can retrieve vocabulary terms near that average. For the neuron in Figure 2, the closest terms are “Bernese mountain dog” and “minivan.” An image-only encoder still gives us the exemplars.

## 3 How many distinct patterns? {#rank}

Four fitted experts might devote most of their capacity to similar images. Another possibility is that one expert accounts for very few observations. The *effective decomposition rank* (EDR) weights each expert by its share of assigned images and accounts for similarities among their representative embeddings.

Two equally common experts with orthogonal representatives have an EDR of two. If the representatives point in the same direction, their EDR is one. The dog and vehicle experts in Figure 2 have an EDR of 1.58. In a ResNet18 neuron, we found four experts and an EDR of 1.88. Three had exemplars showing water towers, chickadees, and bicycles, respectively. The fourth covered mostly weaker activations and had no clear text label.

## 4 Can we recover a known component? {#findings}

For a real neuron, we rarely know in advance which patterns we should find. We constructed synthetic responses from three known components and scaled one component so it could determine the response for many images while remaining absent from the 100 strongest training examples. This component accounted for 33.5% of held-out images for targets constructed from ResNet18 class scores and 27.1% for targets based on WordNet class similarity.

| Target | PFAD | *k*-means | Gaussian mixture |
| --- | ---: | ---: | ---: |
| ResNet18 | **63.3%** | 37.2% | 39.8% |
| WordNet | **43.4%** | 4.4% | 4.7% |

*Table 1: Recall of the hidden component on held-out images.*

All methods received the correct number of components. The clustering baselines learned their groups from the 25 strongest training images and assigned test images using their embeddings. PFAD used the full training sample and could consult each test image’s observed response when assigning it. Even on the ResNet18 targets, PFAD missed more than a third of the hidden component.

In another synthetic experiment, we varied the number of source components from one to five. Mean EDR rose with that number at the tested validation fidelity thresholds of 0.6 and above. On 200 real neurons, we asked whether expert exemplars also looked more alike to a second encoder. Using InceptionV3 to evaluate fits made in SigLIP2, we found gains in embedding similarity, Mono, and Clarity. Win Rate was inconclusive, and the MS score decreased slightly.

We also tested the text labels. In the CoSy evaluation, a text-to-image model generates images from a label. We measure whether those images activate the original neuron more strongly than natural control images. Using the best-scoring label for each neuron, PFAD came within 0.005 of the best area under the ROC curve in four of five model and dataset settings. This comparison asks whether a neuron has at least one good description. Its other labels can fare worse.

## 5 What the rank measures {#limits}

The coordinates matter. On the same 200 neurons, mean EDR was 1.32 with SigLIP2 and 2.53 with DINOv2. Both fits reconstructed held-out responses with an $R^2$ near 0.72. Comparisons across neurons therefore call for a common dataset, reference encoder, routing rule, and model-selection procedure.

A single affine expert can represent a sum of several linear concepts. Conversely, a nonlinear response to one concept may take several experts to approximate. For the neuron we started with, the most informative result is the set of dog images itself. It identifies inputs on which the emergency-vehicle description breaks down and gives us somewhere specific to investigate why.

## Notes

:::variable embedding Reference embedding
The vector supplied by the reference image encoder. Its coordinates are fixed while each expert fits its own weights and offset.
:::
