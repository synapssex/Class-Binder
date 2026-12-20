-- =====================================================================
-- Course photos, colours and "Need to know" guides
-- Photos are free to use from Pexels (pexels.com/license).
-- Safe to run more than once.
-- =====================================================================
alter table public.classes add column if not exists image_url text;
alter table public.classes add column if not exists need_to_know text not null default '';

update public.classes set color = '#2346d6',
  image_url = 'https://images.pexels.com/photos/2881232/pexels-photo-2881232.jpeg?auto=compress&cs=tinysrgb&w=1200',
  need_to_know = $nk$
## What it's about
The first course of Cisco's **CCNA** track. You learn how networks are built and how data moves across them, then set up real switches and routers.

## The 17 modules
1. Networking Today
2. Basic Switch and End Device Configuration
3. Protocols and Models (OSI and TCP/IP)
4. Physical Layer
5. Number Systems (binary and hex)
6. Data Link Layer
7. Ethernet Switching
8. Network Layer
9. Address Resolution (ARP)
10. Basic Router Configuration
11. IPv4 Addressing and subnetting
12. IPv6 Addressing
13. ICMP (ping and traceroute)
14. Transport Layer (TCP and UDP)
15. Application Layer
16. Network Security Fundamentals
17. Build a Small Network

## Tools you'll use
- **Cisco Packet Tracer** for building and testing networks
- **Wireshark** for looking at real network traffic
- A terminal program like **Tera Term** to log in to devices

## Tips
- Practise **subnetting** every day. It shows up everywhere.
- Learn the OSI layers in order. Most topics hang off them.
- Redo the Packet Tracer labs until the commands feel normal.
$nk$
where code = 'CS301';

update public.classes set color = '#7a3fd1',
  image_url = 'https://images.pexels.com/photos/34803990/pexels-photo-34803990.jpeg?auto=compress&cs=tinysrgb&w=1200',
  need_to_know = $nk$
## What it's about
Building real business software in **C#** with Microsoft's **.NET**. The focus is on apps that store and manage data for a company, not just console programs.

## Topics you'll likely cover
- C# basics and object-oriented programming (classes, inheritance, interfaces)
- Building apps with forms or a web front-end
- Connecting an app to a **database** (SQL Server) and running queries from code
- Splitting an app into layers (interface, business logic, data)
- Handling errors and checking what users type in
- Testing and fixing bugs

## Tools you'll use
- **Visual Studio** (the Community edition is free)
- **.NET SDK**
- **SQL Server** or SQL Server Express
- **Git** for saving versions of your project

## Tips
- C# looks a lot like Java, so OOP II and this course help each other.
- Your Database Development (CS217) notes come back here. Keep them.
- Get comfortable with the Visual Studio debugger early.

*General guide. Check your course outline for the exact topics.*
$nk$
where code = 'CS244';

update public.classes set color = '#d6452f',
  image_url = 'https://images.pexels.com/photos/34803979/pexels-photo-34803979.jpeg?auto=compress&cs=tinysrgb&w=1200',
  need_to_know = $nk$
## What it's about
Part two of object-oriented programming, this time in **Java**. You take the OOP ideas from CS260 further and build bigger, better-organised programs.

## Topics you'll likely cover
- Classes and objects review, constructors, `this`
- **Encapsulation:** private fields with getters and setters
- **Inheritance:** `extends` and `super`
- **Polymorphism:** method overriding and overloading
- **Abstract classes** and **interfaces**
- **Exceptions:** `try`, `catch`, `finally` and `throws`
- **Collections:** `ArrayList`, `HashMap`, plus generics
- Reading and writing files
- UML class diagrams

## Tools you'll use
- The **JDK** (Java Development Kit)
- An IDE like **IntelliJ IDEA**, **NetBeans** or **Eclipse**

## Coming from C++?
- No pointers, and memory is cleaned up for you (garbage collection).
- Everything lives inside a class, and the program starts at `public static void main(String[] args)`.
- Java uses `extends` and `implements` instead of C++'s `:` inheritance.

*General guide. Check your course outline for the exact topics.*
$nk$
where code = 'CS262';

update public.classes set color = '#c98418',
  image_url = 'https://images.pexels.com/photos/39204849/pexels-photo-39204849.jpeg?auto=compress&cs=tinysrgb&w=1200',
  need_to_know = $nk$
## What it's about
A capstone project where you plan, build and present a real piece of work, usually software, using what you've learned in the programme.

## Typical stages
1. **Proposal:** the problem, who it's for and what you'll build
2. **Requirements:** what the system must do
3. **Design:** diagrams like UML, ERDs and screen mock-ups
4. **Build:** the actual project
5. **Testing:** proving it works
6. **Documentation:** a written report
7. **Presentation and demo**

## Tools that help
- **Git and GitHub** for version control
- **Trello** or a simple to-do list for tasks
- **draw.io** for diagrams

## Tips
- Pick something you can finish. A small project that works beats a big one that doesn't.
- Set weekly goals and show your supervisor progress often.
- Write the report as you go, not at the end.

*General guide. Your lecturer's brief has the real requirements and deadlines.*
$nk$
where code = 'CS299';

update public.classes set color = '#0f8a7e',
  image_url = 'https://images.pexels.com/photos/6238050/pexels-photo-6238050.jpeg?auto=compress&cs=tinysrgb&w=1200',
  need_to_know = $nk$
## What it's about
The maths that comes before calculus: functions, graphs and trigonometry. It's useful for programming, graphics and game development too.

## Topics you'll likely cover
- **Functions:** domain, range, composition and inverses
- **Graphs:** shifting, stretching and reflecting them
- **Linear and quadratic** functions
- **Polynomials and rational functions**
- **Exponential and logarithmic** functions
- **Trigonometry:** the unit circle, sine, cosine and tangent, identities and solving triangles
- Possibly sequences and series

## Tools you'll use
- A **scientific calculator**
- **Desmos** (free online) for graphing

## Tips
- Do lots of practice questions. Watching isn't enough for maths.
- Learn the unit circle values for 30°, 45° and 60°.
- When you're stuck, sketch the graph.

*General guide. Check your course outline for the exact topics.*
$nk$
where code = 'MA124';

update public.classes set color = '#c2387a',
  image_url = 'https://images.pexels.com/photos/8062403/pexels-photo-8062403.jpeg?auto=compress&cs=tinysrgb&w=1200',
  need_to_know = $nk$
## What it's about
A life-skills course that follows on from Adulting 101, about handling everyday adult responsibilities.

## Topics it may cover
- Budgeting and saving
- Banking, credit and avoiding debt
- CVs, job applications and interviews
- Workplace habits and professionalism
- Time management and staying organised
- Looking after your wellbeing

## Tips
- Use real examples from your own life for assignments.
- Start a simple budget now. It makes the course much easier.

*This course is specific to the school, so this is only a general guide. Admins: update it from the course outline.*
$nk$
where code = 'GE002';

update public.classes set color = '#14161c',
  image_url = 'https://images.pexels.com/photos/7504783/pexels-photo-7504783.jpeg?auto=compress&cs=tinysrgb&w=1200',
  need_to_know = $nk$
## What it's about
An elective on **strategic management**: how organisations decide where they're going and how they plan to win.

## Topics you'll likely cover
- Mission, vision and goals
- **SWOT** analysis (strengths, weaknesses, opportunities, threats)
- **PESTLE** analysis (outside factors like politics, economy and technology)
- **Porter's Five Forces** (how competitive an industry is)
- Competitive strategies: low cost, standing out, focusing on a niche
- Putting a strategy into action and checking how it's going
- Case studies of real businesses

## Tips
- Learn each framework with one real company as your example.
- In exams, apply the framework to the case. Don't just list the theory.

*General guide. Check your course outline for the exact topics.*
$nk$
where code = 'LS124';

update public.classes set color = '#2f7fd8',
  image_url = 'https://images.pexels.com/photos/15410078/pexels-photo-15410078.jpeg?auto=compress&cs=tinysrgb&w=1200',
  need_to_know = $nk$
## What it's about
An elective introduction to **psychology**, the science of how people think, feel and behave.

## Topics you'll likely cover
- What psychology is, and its research methods
- The **brain and nervous system**
- Sensation and perception
- **Learning:** classical and operant conditioning
- **Memory** and thinking
- Motivation and emotion
- Human development across life
- Personality
- Psychological disorders and treatment

## Tips
- Make flashcards for key terms and the names behind famous studies (like Pavlov and Skinner).
- Link each theory to an everyday example. It makes exam answers stronger.

*General guide. Check your course outline for the exact topics.*
$nk$
where code = 'GE101';

select code, name, color, left(image_url, 50) as image, length(need_to_know) as guide_chars from public.classes order by position;
