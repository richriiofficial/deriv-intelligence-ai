import "./style.css";
const navLinks = document.querySelectorAll(".nav[href^='#']");
navLinks.forEach(link => link.addEventListener("click", () => {
  navLinks.forEach(item => item.classList.remove("active"));
  link.classList.add("active");
}));
