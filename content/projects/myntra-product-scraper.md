---
title: Myntra product scraper
summary: A Jupyter notebook that walks Myntra's product listings page by page and saves name, brand, price and link for each item as structured JSON.
kind: experiment
role: Author
start: "2023-07"
order: 7
stack: [Python, Jupyter, Requests, Beautiful Soup]
tags: [python, data]
links:
  repo: https://github.com/akshay-bharadva/myntra-product-scrapping
---

A small data-collection experiment: it follows pagination through a category or search result, extracts the key details for each product and writes one JSON file per page, so the data is easy to inspect and load elsewhere.
