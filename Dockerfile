# Multi-stage Docker build for lightweight and lightning-fast serving
FROM node:20-alpine AS build

WORKDIR /app

# Copy dependency definitions
COPY package*.json ./
RUN npm install

# Optional build-time AI settings (leave empty: the app runs fully offline without a key)
ARG VITE_LLM_API_KEY=
ARG VITE_LLM_MODEL=
ENV VITE_LLM_API_KEY=$VITE_LLM_API_KEY
ENV VITE_LLM_MODEL=$VITE_LLM_MODEL

# Copy application source code
COPY . .

# Build production bundle
RUN npm run build

# Stage 2: Serve using ultra-lightweight Nginx alpine
FROM nginx:alpine

# Copy built assets
COPY --from=build /app/dist /usr/share/nginx/html

# Custom nginx config: listens on 3000, falls back to index.html
COPY nginx.conf /etc/nginx/conf.d/default.conf

# Port 3000 as standard submission port
EXPOSE 3000

CMD ["nginx", "-g", "daemon off;"]
