FROM maven:3.9-eclipse-temurin-21 AS build
WORKDIR /app
COPY pom.xml .
RUN mvn -q -B dependency:go-offline
COPY database database
COPY src src
RUN mvn -q -B package

FROM eclipse-temurin:21-jre
WORKDIR /app
COPY --from=build /app/target/clinic.jar clinic.jar
USER 1000
CMD ["java", "-XX:MaxRAMPercentage=70", "-jar", "clinic.jar"]
