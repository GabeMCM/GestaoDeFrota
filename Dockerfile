FROM denoland/deno:alpine-1.46.3

WORKDIR /app

# Usuário não-root padrão do Deno para segurança
USER deno

# Pré-cachear dependências
COPY --chown=deno:deno deno.json .
RUN deno cache --reload --lock-write=false deno.json || true

# Copiar o restante da aplicação
COPY --chown=deno:deno . .

# Porta padrão (Render injeta a variável PORT automaticamente)
ENV PORT=8000
EXPOSE ${PORT}

# Execução da aplicação
CMD ["run", "--allow-net", "--allow-read", "--allow-env", "src/server.ts"]
