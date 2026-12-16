---
title: Template Management System
subtitle: Generate PDF documents from templates with data placeholders
summary: A Java Spring MVC web app where admins define template types and users build templates with placeholders, upload data and generate PDFs in bulk.
kind: project
role: Developer
start: "2023-02"
end: "2023-06"
order: 6
stack: [Java, Spring MVC, JSP, MySQL]
tags: [java, document automation]
links:
  repo: https://github.com/akshay-bharadva/template-management-system
---

## The problem

Teams that produce many similar documents (letters, certificates, notices) waste hours filling them in by hand.

## What I built

- Admins create template types and default categories.
- Users build templates from a default or from scratch, with placeholders for the data that changes.
- For each template the app generates a spreadsheet format to fill in; uploaded data is validated, and valid rows become PDF documents.
- Users see what they uploaded and every document it produced.

## What I learned

Designing roles and permissions from requirements, validating user-supplied files before trusting them, and working through a prototype model as requirements changed.
