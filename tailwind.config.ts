import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        brand: {
          50: "#EAF3EE",
          100: "#D3E6DB",
          400: "#3F7A5A",
          500: "#1F5A3A",
          600: "#154530"
        },
        status: {
          ganho: "#0F9D58",
          ganhoBg: "#E3F6EB",
          boa: "#E8930C",
          boaBg: "#FDF1DD",
          analise: "#2F6FED",
          analiseBg: "#E7EFFE",
          perdido: "#D93A3A",
          perdidoBg: "#FCEAEA"
        }
      },
      borderRadius: {
        xl: "14px"
      }
    }
  },
  plugins: []
};

export default config;
