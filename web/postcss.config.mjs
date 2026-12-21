import tailwind from "tailwindcss";
export default {
  plugins: [
    tailwind({ content: ["./web/*.tsx"], corePlugins: { preflight: false } }),
  ],
};
